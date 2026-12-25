//! Turntable edits use the configured image API directly. No project paths,
//! chat history, or other attachments are part of the HTTP request.
use super::image_providers::{load_image_provider, StoredImageProvider};
use crate::{
    error::{CommandError, CommandResult},
    workspace::workspace_path,
    AppState,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{
    codecs::png::{PngDecoder, PngEncoder},
    DynamicImage, ExtendedColorType, ImageEncoder, Limits,
};
use reqwest::{header::CONTENT_TYPE, redirect, Client, Url};
use serde::Deserialize;
use std::{
    fs::{self, File},
    io::{Cursor, Write},
    path::Path,
    time::Duration,
};
use tauri::State;
use tokio::sync::Semaphore;
use uuid::Uuid;

const MAX_PNG: usize = 8 * 1024 * 1024;
const MAX_MESSAGE: usize = 12 * 1024 * 1024;
const MAX_PROMPT: usize = 16 * 1024;
const MAX_SIDE: u32 = 2048;
const DEADLINE: Duration = Duration::from_secs(180);
static EDITS: Semaphore = Semaphore::const_new(2);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TurntableEditInput {
    provider_id: String,
    guide_png: String,
    prompt: String,
}

#[derive(Deserialize)]
struct EditResponse {
    data: [EditImage; 1],
}

#[derive(Deserialize)]
struct EditImage {
    b64_json: String,
}

fn invalid_provider() -> CommandError {
    CommandError::new(
        "invalid_provider",
        "Select a configured OpenAI-compatible image provider that supports image edits.",
    )
}

fn validate_prompt(prompt: &str) -> CommandResult<()> {
    if prompt.len() > MAX_PROMPT
        || prompt.trim().is_empty()
        || prompt
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
    {
        return Err(CommandError::new(
            "invalid_prompt",
            "Provide a nonempty editing prompt of at most 16 KiB.",
        ));
    }
    Ok(())
}

// Decode to the pixel level before trusting either side of this boundary.
// Re-encoding strips text chunks, embedded profiles and any appended bytes.
fn clean_png(encoded: &str, description: &str) -> CommandResult<Vec<u8>> {
    let invalid = || {
        CommandError::new(
            "invalid_image",
            format!("{description} must be a single PNG up to 2048 × 2048 pixels and 8 MiB."),
        )
    };
    if encoded.len() > MAX_PNG.div_ceil(3) * 4 {
        return Err(invalid());
    }
    let raw = STANDARD.decode(encoded).map_err(|_| invalid())?;
    if raw.len() > MAX_PNG {
        return Err(invalid());
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE);
    limits.max_image_height = Some(MAX_SIDE);
    limits.max_alloc = Some(48 * 1024 * 1024);
    let decoder = PngDecoder::with_limits(Cursor::new(raw), limits).map_err(|_| invalid())?;
    if decoder.is_apng().map_err(|_| invalid())? {
        return Err(invalid());
    }
    let pixels = DynamicImage::from_decoder(decoder)
        .map_err(|_| invalid())?
        .into_rgba8();
    let mut png = Vec::new();
    PngEncoder::new(&mut png)
        .write_image(
            &pixels,
            pixels.width(),
            pixels.height(),
            ExtendedColorType::Rgba8,
        )
        .map_err(|_| invalid())?;
    if png.len() > MAX_PNG {
        return Err(invalid());
    }
    Ok(png)
}

fn edit_endpoint(base: &str) -> CommandResult<Url> {
    if base.len() > 2048
        || base.contains('\\')
        || base.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err(invalid_provider());
    }
    let mut url = Url::parse(base).map_err(|_| invalid_provider())?;
    let debug_loopback = cfg!(any(test, debug_assertions))
        && url.scheme() == "http"
        && matches!(url.host_str(), Some("127.0.0.1" | "[::1]" | "localhost"));
    if (url.scheme() != "https" && !debug_loopback)
        || !url.has_host()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid_provider());
    }
    // Existing settings accept the API root or the full generation endpoint.
    let path = url.path().trim_end_matches('/');
    let root = ["/images/generations", "/images/edits", "/models"]
        .iter()
        .find_map(|suffix| path.strip_suffix(suffix))
        .unwrap_or(path);
    url.set_path(&format!("{root}/images/edits"));
    Ok(url)
}

fn configured_provider(state: &AppState, id: &str) -> CommandResult<StoredImageProvider> {
    if id.is_empty()
        || id.len() > 128
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
    {
        return Err(invalid_provider());
    }
    // Deserialization failures can include raw settings. Never return those to the UI.
    let provider = load_image_provider(state, id)
        .map_err(|_| invalid_provider())?
        .ok_or_else(invalid_provider)?;
    if provider.id != id
        || provider.provider_type != "openai-compatible"
        || provider.model.trim().is_empty()
        || provider.model.len() > 160
        || provider.model.chars().any(char::is_control)
        || provider.api_key.is_empty()
        || provider.api_key.len() > 8192
        || !provider.api_key.bytes().all(|c| c.is_ascii_graphic())
    {
        return Err(invalid_provider());
    }
    Ok(provider)
}

// reqwest in this app has JSON and rustls enabled, without the multipart
// feature. Keep all MIME header names and the filename constant. User input
// only occurs inside parts, delimited by a new random boundary per invocation.
fn edit_body(model: &str, prompt: &str, guide: &[u8]) -> (String, Vec<u8>) {
    let boundary = format!("SpriteStudio-{}", Uuid::new_v4().simple());
    let mut body = Vec::with_capacity(prompt.len() + guide.len() + 1024);
    let mut field = |name: &str, value: &str| {
        body.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n").as_bytes());
    };
    field("model", model);
    field("prompt", prompt);
    field("size", "1024x1024");
    field("n", "1");
    // GPT Image models return b64_json by default and reject response_format.
    if model.eq_ignore_ascii_case("dall-e-2") {
        field("response_format", "b64_json");
    }
    body.extend_from_slice(format!(
        "--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"guide.png\"\r\nContent-Type: image/png\r\n\r\n"
    ).as_bytes());
    body.extend_from_slice(guide);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    (format!("multipart/form-data; boundary={boundary}"), body)
}

fn request_error(error: reqwest::Error) -> CommandError {
    let message = if error.is_timeout() {
        "The image edit timed out. Check the provider before retrying."
    } else {
        "Could not complete the image edit. Check the provider endpoint and connection."
    };
    CommandError::new("provider_error", message)
}

fn response_too_large() -> CommandError {
    CommandError::new(
        "provider_error",
        "The image provider response exceeded 12 MiB.",
    )
}

async fn request_image(
    endpoint: Url,
    provider: &StoredImageProvider,
    prompt: &str,
    guide: &[u8],
    deadline: Duration,
) -> CommandResult<Vec<u8>> {
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(deadline)
        .redirect(redirect::Policy::none())
        .retry(reqwest::retry::never())
        .build()
        .map_err(request_error)?;
    let (content_type, body) = edit_body(&provider.model, prompt, guide);
    let mut response = client
        .post(endpoint)
        .bearer_auth(&provider.api_key)
        .header(CONTENT_TYPE, content_type)
        .body(body)
        .send()
        .await
        .map_err(request_error)?;
    if !response.status().is_success() {
        // Error bodies can echo API keys, prompts, or provider-internal paths.
        let status = response.status().as_u16();
        let hint = match status {
            401 | 403 => "Check the API key and model access.",
            429 => "Check the provider's rate limit and quota.",
            _ => "Check that the selected model and API support PNG image edits.",
        };
        return Err(CommandError::new(
            "provider_error",
            format!("Image edit failed (HTTP {status}). {hint}"),
        ));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_MESSAGE as u64)
    {
        return Err(response_too_large());
    }
    // A response using chunked transfer may have no Content-Length.
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(request_error)? {
        if chunk.len() > MAX_MESSAGE - bytes.len() {
            return Err(response_too_large());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

fn read_result(response: &[u8]) -> CommandResult<String> {
    // Never fetch a provider-supplied URL. Accept exactly one inline PNG.
    let result: EditResponse = serde_json::from_slice(response).map_err(|_| {
        CommandError::new(
            "provider_error",
            "The image API must return one base64 PNG in data[0].b64_json.",
        )
    })?;
    Ok(STANDARD.encode(clean_png(&result.data[0].b64_json, "The edited image")?))
}

fn worker_error(_: tokio::task::JoinError) -> CommandError {
    CommandError::new("image_error", "Could not process the turntable image.")
}

#[tauri::command]
pub async fn ai_turntable_edit(
    input: TurntableEditInput,
    state: State<'_, AppState>,
) -> CommandResult<String> {
    let _permit = EDITS.try_acquire().map_err(|_| {
        CommandError::new(
            "provider_busy",
            "Wait for an image edit to finish before starting another.",
        )
    })?;
    validate_prompt(&input.prompt)?;
    let provider = configured_provider(&state, &input.provider_id)?;
    let endpoint = edit_endpoint(&provider.base_url)?;
    let guide = tokio::task::spawn_blocking(move || clean_png(&input.guide_png, "The guide"))
        .await
        .map_err(worker_error)??;
    let response = request_image(endpoint, &provider, &input.prompt, &guide, DEADLINE).await?;
    tokio::task::spawn_blocking(move || read_result(&response))
        .await
        .map_err(worker_error)?
}

fn write_new(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = File::create_new(path)?;
    if let Err(error) = file.write_all(bytes) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(error);
    }
    Ok(())
}

fn export_guide(
    state: &AppState,
    workspace_id: &str,
    guide_png: &str,
    prompt: &str,
) -> CommandResult<String> {
    if workspace_id.is_empty() || workspace_id.len() > 128 {
        return Err(CommandError::new(
            "invalid_workspace",
            "Select a project first.",
        ));
    }
    validate_prompt(prompt)?;
    let png = clean_png(guide_png, "The guide")?;
    let root = workspace_path(state, workspace_id)?;
    let folder = root.join("exports").canonicalize()?;
    if !folder.starts_with(&root) {
        return Err(CommandError::new(
            "path_outside_workspace",
            "Exports must stay inside the project.",
        ));
    }
    let stem = format!("turntable-guide-{}", Uuid::new_v4());
    let image = folder.join(format!("{stem}.png"));
    let text = folder.join(format!("{stem}.txt"));
    write_new(&image, &png)?;
    if let Err(error) = write_new(&text, prompt.as_bytes()) {
        let _ = fs::remove_file(&image);
        return Err(error.into());
    }
    Ok(image.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn export_turntable_guide(
    workspace_id: String,
    guide_png: String,
    prompt: String,
    state: State<'_, AppState>,
) -> CommandResult<String> {
    let state = state.inner().clone();
    tokio::task::spawn_blocking(move || export_guide(&state, &workspace_id, &guide_png, &prompt))
        .await
        .map_err(worker_error)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use rusqlite::Connection;
    use serde_json::json;
    use std::{
        io::{BufRead, BufReader, Read},
        net::TcpListener,
        thread,
    };

    fn png(width: u32, height: u32) -> Vec<u8> {
        let image = RgbaImage::from_pixel(width, height, Rgba([63, 72, 195, 200]));
        let mut bytes = Vec::new();
        PngEncoder::new(&mut bytes)
            .write_image(&image, width, height, ExtendedColorType::Rgba8)
            .unwrap();
        bytes
    }

    fn provider() -> StoredImageProvider {
        StoredImageProvider {
            id: "custom-1".into(),
            name: "Mock".into(),
            provider_type: "openai-compatible".into(),
            base_url: "https://example.test/v1".into(),
            api_key: "synthetic-secret".into(),
            model: "gpt-image-1.5".into(),
        }
    }

    #[test]
    fn validates_settings_and_resolves_the_edit_endpoint_only() {
        for suffix in ["", "/", "/images/generations", "/images/edits/", "/models"] {
            let base = format!("https://example.test/foo/v1{suffix}");
            assert_eq!(
                edit_endpoint(&base).unwrap().as_str(),
                "https://example.test/foo/v1/images/edits"
            );
        }
        for base in [
            "file:///guide.png",
            "http://example.test",
            "https://host.test/v1?token=example",
            "https://name:password@host.test/",
            "https://host.test#fragment",
            "https://host.test\\@elsewhere.test",
        ] {
            assert_eq!(edit_endpoint(base).unwrap_err().code, "invalid_provider");
        }
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE provider_settings(provider TEXT, enabled INTEGER, settings_json TEXT);",
        )
        .unwrap();
        let mut mock = provider();
        let status = crate::providers::image_providers::image_provider_status(&mock);
        let payload = serde_json::to_value(status).unwrap();
        assert_eq!(payload["providerType"], "openai-compatible");
        assert_eq!(payload["hasApiKey"], true);
        assert!(!payload.to_string().contains(&mock.api_key));
        db.execute(
            "INSERT INTO provider_settings VALUES('image:custom-1',1,?1)",
            [serde_json::to_string(&mock).unwrap()],
        )
        .unwrap();
        let state = AppState::from_connection(db);
        assert_eq!(
            configured_provider(&state, "custom-1").unwrap().model,
            "gpt-image-1.5"
        );
        for id in ["missing", "imagegen", "file:///tmp", "https://host.test"] {
            assert!(configured_provider(&state, id).is_err());
        }
        mock.provider_type = "grok".into();
        state
            .db
            .lock()
            .unwrap()
            .execute(
                "UPDATE provider_settings SET settings_json=?1",
                [serde_json::to_string(&mock).unwrap()],
            )
            .unwrap();
        assert!(configured_provider(&state, "custom-1").is_err());
        state
            .db
            .lock()
            .unwrap()
            .execute("UPDATE provider_settings SET enabled=0", [])
            .unwrap();
        assert!(configured_provider(&state, "custom-1").is_err());
    }

    #[test]
    fn limits_prompts_and_rejects_non_pngs_and_oversize_images() {
        for prompt in [" ", "\0bad", &"x".repeat(MAX_PROMPT + 1)] {
            assert!(validate_prompt(prompt).is_err());
        }
        assert!(validate_prompt("North\r\nWest → East").is_ok());
        for invalid in [
            "bad*base64".into(),
            STANDARD.encode(b"not an image"),
            STANDARD.encode(png(MAX_SIDE + 1, 1)),
            "A".repeat(MAX_PNG.div_ceil(3) * 4 + 4),
        ] {
            assert_eq!(
                clean_png(&invalid, "Guide").unwrap_err().code,
                "invalid_image"
            );
        }
        assert!(serde_json::from_value::<TurntableEditInput>(json!({
            "providerId":"abc","guidePng":"unused","prompt":"test","baseUrl":"https://other.test"
        }))
        .is_err());
    }

    #[test]
    fn accepts_only_one_inline_image_and_strips_appended_data() {
        let mut raw = png(18, 21);
        let clean_len = raw.len();
        raw.extend_from_slice(b"extra-private-data");
        let image = json!({"b64_json": STANDARD.encode(raw),"url":"https://unused.test/image"});
        let answer = json!({"data":[image]});
        let png = STANDARD
            .decode(read_result(&serde_json::to_vec(&answer).unwrap()).unwrap())
            .unwrap();
        assert_eq!(png.len(), clean_len);
        assert_eq!(
            image::load_from_memory(&png)
                .unwrap()
                .to_rgba8()
                .get_pixel(0, 0)
                .0,
            [63, 72, 195, 200]
        );
        for invalid in [
            json!({"data":[]}),
            json!({"data":[image,image]}),
            json!({"data":[{"url":"http://localhost/untrusted"}]}),
            json!({"data":[{"b64_json": STANDARD.encode(b"unauthorized")}]}),
        ] {
            assert!(read_result(&serde_json::to_vec(&invalid).unwrap()).is_err());
        }
    }

    #[test]
    fn exports_a_1024_square_guide_and_prompt_without_a_provider_or_overwrite() {
        let root = std::env::temp_dir().join(format!("guide-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE projects(id TEXT, path TEXT);")
            .unwrap();
        db.execute(
            "INSERT INTO projects VALUES('project',?1)",
            [root.to_string_lossy()],
        )
        .unwrap();
        let state = AppState::from_connection(db);
        let input = STANDARD.encode(png(1024, 1024));
        let prompt = "One guide\nEight directions.";
        let first = export_guide(&state, "project", &input, prompt).unwrap();
        let second = export_guide(&state, "project", &input, prompt).unwrap();
        assert_ne!(first, second);
        for file in [first, second] {
            let path = Path::new(&file);
            assert!(path.starts_with(root.join("exports").canonicalize().unwrap()));
            assert!(path
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("turntable-guide-"));
            assert!(write_new(path, b"collision").is_err());
            assert_eq!(image::image_dimensions(path).unwrap(), (1024, 1024));
            assert_eq!(
                fs::read_to_string(path.with_extension("txt")).unwrap(),
                prompt
            );
        }
        assert_eq!(
            export_guide(&state, "../project", &input, prompt)
                .unwrap_err()
                .code,
            "workspace_not_found"
        );
        #[cfg(unix)]
        {
            let outside = root.with_extension("outside");
            fs::create_dir_all(&outside).unwrap();
            fs::rename(root.join("exports"), root.join("previous")).unwrap();
            std::os::unix::fs::symlink(&outside, root.join("exports")).unwrap();
            assert_eq!(
                export_guide(&state, "project", &STANDARD.encode(png(2, 2)), prompt)
                    .unwrap_err()
                    .code,
                "path_outside_workspace"
            );
            assert_eq!(fs::read_dir(&outside).unwrap().count(), 0);
            fs::remove_dir(outside).unwrap();
        }
        fs::remove_dir_all(root).unwrap();
    }

    fn check_multipart(content_type: &str, body: &[u8], model: &str, prompt: &str, guide: &[u8]) {
        let boundary = content_type
            .strip_prefix("multipart/form-data; boundary=")
            .unwrap();
        let text = String::from_utf8_lossy(body);
        for (field, value) in [
            ("model", model),
            ("prompt", prompt),
            ("size", "1024x1024"),
            ("n", "1"),
        ] {
            assert!(text.contains(&format!("name=\"{field}\"\r\n\r\n{value}\r\n--{boundary}")));
        }
        assert_eq!(text.matches("Content-Disposition: form-data;").count(), 5);
        assert_eq!(text.matches("filename=").count(), 1);
        assert!(text.contains("name=\"image\"; filename=\"guide.png\"\r\nContent-Type: image/png"));
        assert!(!text.contains("response_format"));
        assert!(!text.contains("synthetic-secret"));
        let tail = format!("\r\n--{boundary}--\r\n");
        assert!(body.strip_suffix(tail.as_bytes()).unwrap().ends_with(guide));
    }

    #[test]
    fn gpt_image_accepts_one_multipart_guide_without_legacy_response_format() {
        let image = png(1024, 1024);
        let prompt = "Draw a new view.\nUse the guide.";
        for model in ["gpt-image-1", "gpt-image-1.5"] {
            let (kind, body) = edit_body(model, prompt, &image);
            check_multipart(&kind, &body, model, prompt, &image);
        }
    }

    fn serve_once(listener: TcpListener, response: String, delayed: bool) -> (String, Vec<u8>) {
        let (stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut input = BufReader::new(stream);
        let mut line = String::new();
        input.read_line(&mut line).unwrap();
        assert_eq!(line, "POST /v1/images/edits HTTP/1.1\r\n");
        let (mut length, mut content_type, mut authorized) = (0, String::new(), false);
        loop {
            line.clear();
            assert!(input.read_line(&mut line).unwrap() > 0);
            if line == "\r\n" {
                break;
            }
            let (name, value) = line.trim().split_once(": ").unwrap();
            match name.to_ascii_lowercase().as_str() {
                "content-length" => length = value.parse().unwrap(),
                "content-type" => content_type = value.to_owned(),
                "authorization" => authorized = value == "Bearer synthetic-secret",
                _ => {}
            }
        }
        let mut body = vec![0; length];
        input.read_exact(&mut body).unwrap();
        assert!(authorized);
        write!(input.get_mut(), "HTTP/1.1 {response}").unwrap();
        if delayed {
            // Headers have already arrived. The deadline must also bound a stalled body.
            thread::sleep(Duration::from_millis(600));
        }
        (content_type, body)
    }

    // Only this integration check requires an OS loopback socket. All inputs,
    // outputs, API settings and credentials are synthetic.
    #[tokio::test]
    #[ignore = "requires a loopback port, run providers::turntable_ai with --include-ignored"]
    async fn mock_edit_server_receives_one_guide_and_cannot_redirect_or_echo_secrets() {
        let image = png(18, 21);
        let payload = json!({"data":[{"b64_json":STANDARD.encode(&image)}]}).to_string();
        let prompt = "Eight walking poses.";
        let cases = [
            (
                200,
                format!(
                    "200 OK\r\nContent-Length: {}\r\n\r\n{payload}",
                    payload.len()
                ),
            ),
            (
                401,
                "401 Unauthorized\r\nContent-Length: 16\r\n\r\nsynthetic-secret".into(),
            ),
            (
                307,
                "307 Temporary Redirect\r\nLocation: /redirect\r\nContent-Length: 0\r\n\r\n".into(),
            ),
            (
                413,
                format!("200 OK\r\nContent-Length: {}\r\n\r\n", MAX_MESSAGE + 1),
            ),
            (408, "200 OK\r\nContent-Length: 42\r\n\r\n".into()),
        ];
        for (code, response) in cases {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let base = format!("http://{}/v1", listener.local_addr().unwrap());
            let server = thread::spawn(move || serve_once(listener, response, code == 408));
            let mock = provider();
            let deadline = Duration::from_millis(if code == 408 { 300 } else { 3000 });
            let response = request_image(
                edit_endpoint(&base).unwrap(),
                &mock,
                prompt,
                &image,
                deadline,
            )
            .await;
            let (kind, body) = server.join().unwrap();
            check_multipart(&kind, &body, &mock.model, prompt, &image);
            match code {
                200 => assert_eq!(
                    read_result(&response.unwrap()).unwrap(),
                    STANDARD.encode(&image)
                ),
                413 => assert!(response.unwrap_err().message.contains("12 MiB")),
                408 => assert!(response.unwrap_err().message.contains("timed out")),
                _ => {
                    let error = response.unwrap_err();
                    assert!(error.message.contains(&format!("HTTP {code}")));
                    assert!(!error.message.contains("synthetic-secret"));
                }
            }
        }
    }
}
