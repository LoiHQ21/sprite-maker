use super::{check_folder, decode_frame, encode_png, file_stem, PendingFiles, TurntableInput};
use crate::{
    animations::export_metadata::EXPORT_FORMAT_SPRITE_STUDIO,
    error::{CommandError, CommandResult},
    models::ExportResult,
    workspace::workspace_path,
    AppState,
};
use image::{imageops, RgbaImage};
use serde_json::json;
use tauri::State;
use uuid::Uuid;

// Export directly from the preview without registering draft assets or
// requiring a pre-existing animation. Each motion occupies one complete row.
pub(super) fn export_turntable_sheet_inner(
    input: TurntableInput,
    state: &AppState,
) -> CommandResult<ExportResult> {
    input.validate()?;
    let root = workspace_path(state, &input.workspace_id)?;
    {
        let connection = state
            .db
            .lock()
            .map_err(|_| CommandError::new("database_locked", "Database lock was poisoned"))?;
        input.asset_category(&connection)?;
    }
    let folder = root.join("exports");
    check_folder(&root, &folder)?;

    let stem = file_stem(&input.name, &Uuid::new_v4().to_string());
    let file_name = format!("{stem}.png");
    let png_path = folder.join(&file_name);
    let metadata_path = folder.join(format!("{stem}.json"));
    let size = input.size;
    let columns = input.clips[0].frames.len() as u32;
    let rows = input.clips.len() as u32;
    let (width, height) = (columns * size, rows * size);
    let mut sheet = RgbaImage::new(width, height);
    let mut directions = Vec::new();
    let mut frames = Vec::new();
    let duration_ms = (1000.0 / input.fps).round() as u32;

    for (row, clip) in input.clips.iter().enumerate() {
        let direction = (rows > 1).then(|| clip.suffix.trim().to_ascii_uppercase());
        if let Some(facing) = &direction {
            directions.push(facing.clone());
        }
        for (column, data) in clip.frames.iter().enumerate() {
            let (x, y) = (column as u32 * size, row as u32 * size);
            let image = decode_frame(data, size)?;
            imageops::replace(&mut sheet, &image, x.into(), y.into());
            frames.push(json!({
                "index": frames.len(), "row": row, "column": column, "direction": direction,
                "x": x, "y": y, "width": size, "height": size, "durationMs": duration_ms,
            }));
        }
    }

    let metadata = json!({
        "format": EXPORT_FORMAT_SPRITE_STUDIO, "name": input.name.trim(), "image": file_name,
        "width": width, "height": height, "transparent": true,
        "layout": "grid", "rows": rows, "columns": columns, "spacing": 0, "padding": 0,
        "fps": input.fps, "loop": true, "directions": directions,
        "frameWidth": size, "frameHeight": size, "frameCount": frames.len(), "frames": frames,
    });
    let mut files = PendingFiles::default();
    files.write(png_path.clone(), &encode_png(&sheet)?)?;
    files.write_json(metadata_path.clone(), &metadata)?;
    files.keep();
    Ok(ExportResult {
        png_path: png_path.to_string_lossy().into_owned(),
        metadata_path: metadata_path.to_string_lossy().into_owned(),
        width,
        height,
        format: EXPORT_FORMAT_SPRITE_STUDIO.into(),
    })
}

#[tauri::command]
pub async fn export_turntable_sheet(
    input: TurntableInput,
    state: State<'_, AppState>,
) -> CommandResult<ExportResult> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || export_turntable_sheet_inner(input, &state))
        .await
        .map_err(|error| CommandError::new("turntable_export_failed", error.to_string()))?
}
