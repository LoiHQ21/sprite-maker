//! Bake local turntable renders through the same version and animation tables
//! as imported assets. A directional set is one save, even if a later clip fails.

use crate::{
    assets,
    error::{CommandError, CommandResult},
    models::{Animation, AnimationFrame},
    workspace::workspace_path,
    AppState,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use chrono::Utc;
use image::{codecs::png::PngEncoder, ExtendedColorType, ImageEncoder, RgbaImage};
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use std::{
    collections::HashSet,
    fs::File,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::State;
use uuid::Uuid;

pub(crate) mod sheet;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TurntableInput {
    workspace_id: String,
    worktree_id: Option<String>,
    name: String,
    fps: f64,
    size: u32,
    clips: Vec<Clip>,
}

#[derive(Deserialize)]
struct Clip {
    suffix: String,
    frames: Vec<String>,
}

struct EncodedClip {
    name: String,
    pngs: Vec<Vec<u8>>,
}

fn invalid(message: &str) -> CommandError {
    CommandError::new("invalid_turntable", message)
}

fn decode_frame(data: &str, size: u32) -> CommandResult<RgbaImage> {
    let bytes = (size * size * 4) as usize;
    if data.len() != bytes.div_ceil(3) * 4 {
        return Err(invalid("Frame size does not match the chosen resolution"));
    }
    let pixels = STANDARD
        .decode(data)
        .map_err(|_| invalid("Invalid base64 frame"))?;
    RgbaImage::from_raw(size, size, pixels)
        .filter(|image| image.as_raw().len() == bytes)
        .ok_or_else(|| invalid("Each pixel needs four RGBA channels"))
}

fn encode_png(image: &RgbaImage) -> CommandResult<Vec<u8>> {
    let mut png = Vec::new();
    PngEncoder::new(&mut png).write_image(
        image,
        image.width(),
        image.height(),
        ExtendedColorType::Rgba8,
    )?;
    Ok(png)
}

impl TurntableInput {
    fn validate(&self) -> CommandResult<()> {
        if !(1..=128).contains(&self.workspace_id.len())
            || self
                .worktree_id
                .as_ref()
                .is_some_and(|id| !(1..=128).contains(&id.len()))
        {
            return Err(invalid("Choose a workspace and a valid worktree"));
        }
        let name = self.name.trim();
        if name.is_empty() || name.chars().count() > 96 || name.chars().any(char::is_control) {
            return Err(invalid("Choose a name between 1 and 96 characters"));
        }
        if !(1.0..=60.0).contains(&self.fps) {
            return Err(invalid("Choose a frame rate between 1 and 60 FPS"));
        }
        if !matches!(self.size, 32 | 48 | 64 | 96 | 128) {
            return Err(invalid("Choose 32, 48, 64, 96 or 128 pixels"));
        }
        let limit = match self.clips.len() {
            1 => 64,
            8 => 16,
            _ => return Err(invalid("Save a single loop or all eight directions")),
        };
        let count = self.clips[0].frames.len();
        if !(1..=limit).contains(&count) || self.clips.iter().any(|clip| clip.frames.len() != count)
        {
            return Err(invalid("Choose a supported frame count for every clip"));
        }

        let mut directions = HashSet::new();
        for clip in &self.clips {
            let suffix = clip.suffix.trim();
            if suffix.chars().count() > 24 || suffix.chars().any(char::is_control) {
                return Err(invalid("Choose a shorter clip label"));
            }
            if self.clips.len() == 8 {
                let facing = suffix.to_ascii_uppercase();
                if !matches!(
                    facing.as_str(),
                    "S" | "SE" | "E" | "NE" | "N" | "NW" | "W" | "SW"
                ) || !directions.insert(facing)
                {
                    return Err(invalid("Each compass direction must occur exactly once"));
                }
            }
        }
        Ok(())
    }

    fn asset_category(&self, connection: &rusqlite::Connection) -> CommandResult<&'static str> {
        let kind: Option<String> = if let Some(id) = &self.worktree_id {
            Some(
                connection
                    .query_row(
                        "SELECT kind FROM worktrees WHERE id = ?1 AND project_id = ?2",
                        params![id, self.workspace_id],
                        |row| row.get(0),
                    )
                    .optional()?
                    .ok_or_else(|| {
                        CommandError::new(
                            "invalid_worktree",
                            "Select a worktree in the current project",
                        )
                    })?,
            )
        } else {
            None
        };
        Ok(match kind.as_deref() {
            Some("creature") => "creatures",
            Some("object") => "props",
            _ => "characters",
        })
    }

    fn encode(&self) -> CommandResult<Vec<EncodedClip>> {
        self.validate()?;
        let mut encoded = Vec::new();
        for clip in &self.clips {
            let name = self.name.trim();
            let suffix = clip.suffix.trim();
            // Compass suffixes let pack export infer the facing without imposing
            // an anchor contract on every other clip in the worktree.
            encoded.push(EncodedClip {
                name: if suffix.is_empty() {
                    name.to_owned()
                } else {
                    format!("{name}-{suffix}")
                },
                pngs: clip
                    .frames
                    .iter()
                    .map(|data| encode_png(&decode_frame(data, self.size)?))
                    .collect::<CommandResult<_>>()?,
            });
        }
        Ok(encoded)
    }
}

fn check_folder(root: &Path, folder: &Path) -> CommandResult<()> {
    if !folder.canonicalize()?.starts_with(root) {
        return Err(CommandError::new(
            "path_outside_workspace",
            "Save folders must be inside the project",
        ));
    }
    Ok(())
}

fn file_stem(name: &str, id: &str) -> String {
    let slug: String = name
        .trim()
        .chars()
        .take(42)
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    format!("turn-{slug}-{}", &id[..8])
}

// Register paths only after exclusive creation, so a failed batch can never
// delete or overwrite an existing asset.
#[derive(Default)]
struct PendingFiles(Vec<PathBuf>);

impl PendingFiles {
    fn write(&mut self, path: PathBuf, bytes: &[u8]) -> CommandResult<()> {
        let mut file = File::create_new(&path)?;
        self.0.push(path);
        file.write_all(bytes)?;
        Ok(())
    }

    fn write_json(&mut self, path: PathBuf, data: &impl serde::Serialize) -> CommandResult<()> {
        let json = serde_json::to_vec_pretty(data)
            .map_err(|error| CommandError::new("serialization_error", error.to_string()))?;
        self.write(path, &json)
    }

    fn keep(mut self) {
        self.0.clear();
    }
}

impl Drop for PendingFiles {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = std::fs::remove_file(path);
        }
    }
}

fn save_turntable_inner(input: TurntableInput, state: &AppState) -> CommandResult<Vec<Animation>> {
    // Validate and encode the bounded set before locking SQLite or touching disk.
    let clips = input.encode()?;
    let root = workspace_path(state, &input.workspace_id)?;
    let mut connection = state
        .db
        .lock()
        .map_err(|_| CommandError::new("database_locked", "Database lock was poisoned"))?;
    let transaction = connection.transaction()?;
    let category = input.asset_category(&transaction)?;
    let folder = root.join("assets").join(category);
    let animations = root.join("animations");
    check_folder(&root, &folder)?;
    check_folder(&root, &animations)?;
    let mut files = PendingFiles::default();
    let mut results = Vec::new();
    // Keep the batch identifier before the facing, so the source picker can
    // match the eight exported PNGs for any pose, including repeated renders.
    let batch = file_stem(&input.name, &Uuid::new_v4().to_string());
    for (clip, raw) in clips.into_iter().zip(&input.clips) {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let slug = if input.clips.len() == 8 {
            format!("{batch}-{}", raw.suffix.trim().to_ascii_lowercase())
        } else {
            batch.clone()
        };
        let mut frames = Vec::new();
        for (index, png) in clip.pngs.iter().enumerate() {
            let path = folder.join(format!("{slug}_{:02}.png", index + 1));
            files.write(path.clone(), png)?;
            let asset = assets::inspect(&input.workspace_id, &root, &path, None)?;
            let hash = blake3::hash(png).to_hex();
            assets::upsert_in_transaction(&transaction, &asset, "turntable", hash.as_str())?;
            if let Some(worktree_id) = &input.worktree_id {
                transaction.execute(
                    "INSERT INTO asset_worktrees(asset_id, worktree_id, relationship, created_at) VALUES (?1, ?2, 'owned', ?3)",
                    params![asset.id, worktree_id, now],
                )?;
            }
            frames.push(AnimationFrame {
                asset_id: asset.id,
                duration_ms: None,
                offset_x: 0,
                offset_y: 0,
            });
        }
        let animation = Animation {
            id,
            workspace_id: input.workspace_id.clone(),
            worktree_id: input.worktree_id.clone(),
            name: clip.name,
            fps: input.fps,
            looping: true,
            frames,
            motion_plan: None,
            review_status: "draft".into(),
            created_at: now.clone(),
            updated_at: now,
        };
        files.write_json(
            animations.join(format!("{}.json", animation.id)),
            &animation,
        )?;
        results.push(animation);
    }
    super::write_animation_rows(&transaction, &results)?;
    transaction.commit()?;
    files.keep();
    Ok(results)
}

#[tauri::command]
pub async fn save_turntable(
    input: TurntableInput,
    state: State<'_, AppState>,
) -> CommandResult<Vec<Animation>> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || save_turntable_inner(input, &state))
        .await
        .map_err(|error| CommandError::new("turntable_save_failed", error.to_string()))?
}

#[cfg(test)]
mod tests;
