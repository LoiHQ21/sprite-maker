use super::*;
use crate::{
    animations::preview::export_animation_preview_inner, database,
    models::ExportAnimationPreviewInput,
};
use image::{codecs::gif::GifDecoder, AnimationDecoder};
use std::{fs, io::BufReader};

fn project() -> (PathBuf, AppState) {
    let root = std::env::temp_dir().join(format!("sprite-turntable-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let db = database::open(&root.join("test.sqlite3")).unwrap();
    db.execute(
        "INSERT INTO projects(id,name,path,created_at,last_opened_at) VALUES ('p','Test',?1,'now','now')",
        [root.to_string_lossy()],
    ).unwrap();
    db.execute_batch(
        "INSERT INTO worktrees(id,project_id,name,slug,kind,created_at,updated_at)
         VALUES ('w','p','Hero','hero','character','now','now')",
    )
    .unwrap();
    (root, AppState::from_connection(db))
}

fn request(facings: &[&str]) -> TurntableInput {
    let mut rgba = vec![0u8; 32 * 32 * 4];
    rgba[..4].copy_from_slice(&[18, 32, 50, 210]);
    let first = STANDARD.encode(&rgba);
    rgba[4..8].copy_from_slice(&[18, 55, 99, 255]);
    let second = STANDARD.encode(&rgba);
    TurntableInput {
        workspace_id: "p".into(),
        worktree_id: Some("w".into()),
        name: "Fox walk".into(),
        fps: 12.0,
        size: 32,
        clips: facings
            .iter()
            .map(|facing| Clip {
                suffix: (*facing).into(),
                frames: vec![first.clone(), second.clone()],
            })
            .collect(),
    }
}

const COMPASS: [&str; 8] = ["S", "SE", "E", "NE", "N", "NW", "W", "SW"];

#[test]
fn direction_set_round_trips_through_assets_versions_animations_and_gif() {
    let (root, state) = project();
    let clips = save_turntable_inner(request(&COMPASS), &state).unwrap();
    assert_eq!(clips.len(), 8);
    let mut batch = None;
    for (clip, suffix) in clips.iter().zip(COMPASS) {
        assert_eq!(clip.name, format!("Fox walk-{suffix}"));
        assert_eq!(clip.review_status, "draft");
        assert_eq!(clip.worktree_id.as_deref(), Some("w"));
        assert_eq!(clip.frames.len(), 2);
        let path = root.join("animations").join(format!("{}.json", clip.id));
        let saved: Animation = serde_json::from_reader(File::open(path).unwrap()).unwrap();
        assert!(saved.looping);
        assert_eq!(saved.fps, 12.0);
        let frame_table = crate::animations::load_animation_frames_from_table(
            &state.db.lock().unwrap(),
            &clip.id,
        )
        .unwrap();
        for (index, frame) in saved.frames.iter().enumerate() {
            assert_eq!(frame.asset_id, frame_table[index].asset_id);
            let asset = assets::get_asset(&state, &frame.asset_id).unwrap();
            let ending = format!("-{}_{:02}", suffix.to_ascii_lowercase(), index + 1);
            let prefix = asset.name.strip_suffix(&ending).unwrap();
            assert_eq!(batch.get_or_insert_with(|| prefix.to_owned()), prefix);
            let png = image::open(asset.path).unwrap().to_rgba8();
            assert_eq!(png.get_pixel(0, 0).0, [18, 32, 50, 210]);
            assert_eq!(png.get_pixel(1, 0)[3], if index == 0 { 0 } else { 255 });
        }
    }
    let linked: u32 = state.db.lock().unwrap().query_row(
        "SELECT COUNT(*) FROM asset_worktrees w JOIN asset_versions v USING (asset_id)
         WHERE w.worktree_id='w' AND w.relationship='owned' AND v.change_kind='turntable' AND v.version_number=1",
        [], |row| row.get(0)
    ).unwrap();
    assert_eq!(linked, 16);

    let preview = export_animation_preview_inner(
        &ExportAnimationPreviewInput {
            animation_id: clips[0].id.clone(),
            destination: None,
            format: None,
        },
        &state,
    )
    .unwrap();
    assert_eq!(
        (preview.width, preview.height, preview.frame_count),
        (32, 32, 2)
    );
    let decoder = GifDecoder::new(BufReader::new(File::open(preview.gif_path).unwrap())).unwrap();
    assert_eq!(decoder.into_frames().collect_frames().unwrap().len(), 2);

    drop(state);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn rebaking_in_general_creates_fresh_assets() {
    let (root, state) = project();
    let bake = || {
        let mut input = request(&[""]);
        input.worktree_id = None;
        save_turntable_inner(input, &state).unwrap().remove(0)
    };
    let first = bake();
    let second = bake();
    assert_eq!(first.name, "Fox walk");
    assert_ne!(first.id, second.id);
    assert!(first.worktree_id.is_none());
    assert_eq!(assets::list_assets_inner("p", &state).unwrap().len(), 4);
    drop(state);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn malformed_frames_and_invalid_sets_are_rejected_before_encoding() {
    let mut input = request(&COMPASS);
    input.clips[1].suffix = "s".into();
    assert!(input.encode().is_err());
    let mut input = request(&[""]);
    input.size = u32::MAX;
    assert!(input.encode().is_err());
    input.size = 32;
    input.fps = f64::NAN;
    assert!(input.encode().is_err());
    input.fps = 12.0;
    let valid = input.clips[0].frames[0].clone();
    input.clips[0].frames = vec![valid.clone(); 65];
    assert!(input.encode().is_err());
    input.clips[0].frames = vec![valid, STANDARD.encode([0u8; 32 * 32 * 4 + 1])];
    assert!(input.encode().is_err());
    input.clips[0].frames[1].replace_range(..1, "!");
    assert!(input.encode().is_err());
}

#[test]
fn invalid_worktree_and_late_sql_error_leave_no_partial_batch() {
    let (root, state) = project();
    let mut input = request(&[""]);
    input.worktree_id = Some("missing".into());
    assert_eq!(
        save_turntable_inner(input, &state).unwrap_err().code,
        "invalid_worktree"
    );
    state
        .db
        .lock()
        .unwrap()
        .execute_batch(
            "CREATE TRIGGER reject_second BEFORE INSERT ON animations WHEN NEW.name='Fox walk-SE'
         BEGIN SELECT RAISE(ABORT, 'forced write error'); END;",
        )
        .unwrap();
    assert_eq!(
        save_turntable_inner(request(&COMPASS), &state)
            .unwrap_err()
            .code,
        "database_error"
    );
    for folder in ["assets/characters", "animations"] {
        assert_eq!(fs::read_dir(root.join(folder)).unwrap().count(), 0);
    }
    for table in [
        "assets",
        "asset_worktrees",
        "asset_versions",
        "animations",
        "animation_frames",
    ] {
        let count: u32 = state
            .db
            .lock()
            .unwrap()
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0, "{table}");
    }
    drop(state);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn direct_sheet_preserves_pixels_and_order_without_creating_drafts() {
    let (root, state) = project();
    let mut input = request(&COMPASS);
    input.name = "../Fox / walk".into();
    input.clips[7].frames[1] = STANDARD.encode([128, 33, 44, 255].repeat(32 * 32));
    let output = sheet::export_turntable_sheet_inner(input, &state).unwrap();
    let png = Path::new(&output.png_path);
    assert_eq!(
        png.parent().unwrap(),
        root.canonicalize().unwrap().join("exports")
    );
    let pixels = image::open(png).unwrap().to_rgba8();
    assert_eq!(pixels.dimensions(), (64, 256));
    assert_eq!(pixels.get_pixel(0, 0).0, [18, 32, 50, 210]);
    assert_eq!(pixels.get_pixel(1, 0)[3], 0);
    assert_eq!(pixels.get_pixel(63, 255).0, [128, 33, 44, 255]);
    let json: serde_json::Value =
        serde_json::from_reader(File::open(output.metadata_path).unwrap()).unwrap();
    assert_eq!(json["image"], png.file_name().unwrap().to_str().unwrap());
    assert_eq!(json["fps"], 12.0);
    assert_eq!(json["directions"], serde_json::json!(COMPASS));
    assert_eq!(
        json["frames"][15],
        serde_json::json!({
            "index": 15, "row": 7, "column": 1, "direction": "SW",
            "x": 32, "y": 224, "width": 32, "height": 32, "durationMs": 83,
        })
    );
    let mut single = request(&[""]);
    single.name = "../Fox / walk".into();
    single.worktree_id = None;
    let other = sheet::export_turntable_sheet_inner(single, &state).unwrap();
    assert_ne!(other.png_path, output.png_path);
    assert_eq!(image::image_dimensions(other.png_path).unwrap(), (64, 32));
    assert!(assets::list_assets_inner("p", &state).unwrap().is_empty());
    assert_eq!(fs::read_dir(root.join("animations")).unwrap().count(), 0);
    drop(state);
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn sheet_refuses_symlink_to_an_external_directory() {
    let (root, state) = project();
    let outside = root.with_extension("outside");
    fs::create_dir(&outside).unwrap();
    std::os::unix::fs::symlink(&outside, root.join("exports")).unwrap();
    assert_eq!(
        sheet::export_turntable_sheet_inner(request(&[""]), &state)
            .unwrap_err()
            .code,
        "path_outside_workspace",
    );
    assert_eq!(fs::read_dir(&outside).unwrap().count(), 0);
    drop(state);
    fs::remove_dir_all(root).unwrap();
    fs::remove_dir(outside).unwrap();
}
