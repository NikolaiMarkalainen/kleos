//! Reading order and layout from Poppler's `pdftotext`.
//!
//! Poppler (the PDF library behind most Linux PDF viewers) analyses the page
//! layout: it finds columns and text flows and returns text in reading order.
//! We run its `pdftotext -bbox-layout` tool on the PDF and read the result:
//! pages → flows → blocks → lines → words, each with a bounding box.
//!
//! The PDF is untrusted input, so the tool runs with a time limit and a cap
//! on how much output we accept. Its stderr is discarded (it may quote the
//! file's contents) and nothing is logged.

use std::io::{ErrorKind, Read, Write};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use quick_xml::Reader;
use quick_xml::escape::resolve_predefined_entity;
use quick_xml::events::{BytesStart, Event};

use super::{BoundingBox, PdfOptions, PdfParseError, TextBlock, TextLine};

/// How often to check whether `pdftotext` has finished.
const POLL_INTERVAL: Duration = Duration::from_millis(5);

/// One page as Poppler lays it out.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct PopplerPage {
    pub width: f64,
    pub height: f64,
    pub blocks: Vec<TextBlock>,
}

/// Runs `pdftotext -bbox-layout` on `bytes` and returns its XHTML output.
pub(super) fn run_pdftotext(bytes: &[u8], options: &PdfOptions) -> Result<String, PdfParseError> {
    let mut child = Command::new(&options.pdftotext)
        .args(["-q", "-enc", "UTF-8", "-bbox-layout", "-", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| match error.kind() {
            ErrorKind::NotFound => PdfParseError::ReaderMissing,
            _ => PdfParseError::ReaderFailed(error.to_string()),
        })?;
    let (Some(mut stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(PdfParseError::ReaderFailed("no pipes to pdftotext".into()));
    };

    let limit = options.max_output_bytes;
    let (status, output) = thread::scope(|scope| {
        // Feed and drain the pipes on their own threads so neither side can
        // block the other. A write error just means pdftotext stopped reading.
        scope.spawn(move || {
            let _ = stdin.write_all(bytes);
        });
        let reader = scope.spawn(move || {
            let mut output = Vec::new();
            // One byte over the limit tells us the output was too large;
            // dropping the pipe then makes pdftotext stop.
            let read = stdout.take(limit as u64 + 1).read_to_end(&mut output);
            read.map(|_| output)
        });
        let status = wait_with_timeout(&mut child, options.timeout);
        let output = reader
            .join()
            .map_err(|_| PdfParseError::ReaderFailed("output reader stopped".into()));
        (status, output)
    });

    let status = status?;
    let output = output?.map_err(|error| PdfParseError::ReaderFailed(error.to_string()))?;
    if output.len() > limit {
        return Err(PdfParseError::TooMuchText);
    }
    if !status.success() {
        return Err(PdfParseError::Malformed(match status.code() {
            Some(code) => format!("pdftotext could not read the file (exit code {code})"),
            None => "pdftotext stopped before finishing".to_string(),
        }));
    }
    String::from_utf8(output)
        .map_err(|_| PdfParseError::ReaderFailed("pdftotext output is not UTF-8".into()))
}

/// Waits for `child`, killing it if it runs longer than `timeout`.
fn wait_with_timeout(child: &mut Child, timeout: Duration) -> Result<ExitStatus, PdfParseError> {
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) if started.elapsed() >= timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(PdfParseError::Timeout);
            }
            Ok(None) => thread::sleep(POLL_INTERVAL),
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(PdfParseError::ReaderFailed(error.to_string()));
            }
        }
    }
}

/// Reads `pdftotext -bbox-layout` output into pages of blocks and lines.
///
/// A line's text is its words joined by single spaces; empty lines and
/// blocks are dropped. The document head (title, author and other PDF
/// metadata) is ignored.
pub(super) fn parse_bbox_layout(xml: &str) -> Result<Vec<PopplerPage>, String> {
    let mut reader = Reader::from_str(xml);
    let mut pages: Vec<PopplerPage> = Vec::new();
    let mut flow: Option<u32> = None;
    let mut block: Option<TextBlock> = None;
    let mut line: Option<(BoundingBox, Vec<String>)> = None;
    let mut word: Option<String> = None;

    loop {
        let event = reader.read_event().map_err(|e| e.to_string())?;
        match event {
            Event::Start(ref tag) | Event::Empty(ref tag) => match tag.local_name().as_ref() {
                "page" => {
                    pages.push(PopplerPage {
                        width: number(tag, "width")?,
                        height: number(tag, "height")?,
                        blocks: Vec::new(),
                    });
                    flow = None;
                }
                "flow" => flow = Some(flow.map_or(0, |n| n + 1)),
                "block" => {
                    block = Some(TextBlock {
                        flow: flow.unwrap_or(0),
                        bbox: bbox(tag)?,
                        lines: Vec::new(),
                    });
                }
                "line" => line = Some((bbox(tag)?, Vec::new())),
                "word" if matches!(event, Event::Start(_)) => word = Some(String::new()),
                _ => {}
            },
            Event::Text(text) => {
                if let Some(word) = word.as_mut() {
                    word.push_str(&text);
                }
            }
            Event::GeneralRef(entity) => {
                if let Some(word) = word.as_mut() {
                    match entity.resolve_char_ref() {
                        Ok(Some(c)) => word.push(c),
                        _ => match resolve_predefined_entity(&entity) {
                            Some(resolved) => word.push_str(resolved),
                            None => word.push('\u{FFFD}'),
                        },
                    }
                }
            }
            Event::End(tag) => match tag.local_name().as_ref() {
                "word" => {
                    if let (Some(text), Some((_, words))) = (word.take(), line.as_mut()) {
                        let text = text.trim();
                        if !text.is_empty() {
                            words.push(text.to_string());
                        }
                    }
                }
                "line" => {
                    if let (Some((bbox, words)), Some(block)) = (line.take(), block.as_mut())
                        && !words.is_empty()
                    {
                        block.lines.push(TextLine {
                            text: words.join(" "),
                            bbox,
                        });
                    }
                }
                "block" => {
                    if let (Some(block), Some(page)) = (block.take(), pages.last_mut())
                        && !block.lines.is_empty()
                    {
                        page.blocks.push(block);
                    }
                }
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(pages)
}

/// Reads a numeric attribute.
fn number(tag: &BytesStart, name: &str) -> Result<f64, String> {
    let attribute = tag
        .try_get_attribute(name)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("missing attribute {name}"))?;
    attribute
        .value
        .trim()
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite())
        .map(round2)
        .ok_or_else(|| format!("bad number in {name}"))
}

fn bbox(tag: &BytesStart) -> Result<BoundingBox, String> {
    Ok(BoundingBox {
        x0: number(tag, "xMin")?,
        y0: number(tag, "yMin")?,
        x1: number(tag, "xMax")?,
        y1: number(tag, "yMax")?,
    })
}

fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html xmlns="http://www.w3.org/1999/xhtml">
<head>
<title>Secret title</title>
<meta name="Author" content="Someone"/>
</head>
<body>
<doc>
  <page width="595.500000" height="842.250000">
    <flow>
      <block xMin="58.0" yMin="100.0" xMax="200.0" yMax="140.0">
        <line xMin="58.0" yMin="100.0" xMax="150.0" yMax="112.0">
          <word xMin="58.0" yMin="100.0" xMax="100.0" yMax="112.0">CONTACT</word>
        </line>
        <line xMin="58.0" yMin="114.0" xMax="200.123456" yMax="126.0">
          <word xMin="58.0" yMin="114.0" xMax="120.0" yMax="126.0">R&amp;D</word>
          <word xMin="124.0" yMin="114.0" xMax="200.0" yMax="126.0">K&#228;ytt&#xF6;</word>
        </line>
        <line xMin="58.0" yMin="128.0" xMax="60.0" yMax="140.0">
          <word xMin="58.0" yMin="128.0" xMax="60.0" yMax="140.0"> </word>
        </line>
      </block>
    </flow>
    <flow>
      <block xMin="300.0" yMin="100.0" xMax="400.0" yMax="112.0">
        <line xMin="300.0" yMin="100.0" xMax="400.0" yMax="112.0">
          <word xMin="300.0" yMin="100.0" xMax="400.0" yMax="112.0">EXPERIENCE</word>
        </line>
      </block>
    </flow>
  </page>
  <page width="595.5" height="842.25">
  </page>
</doc>
</body>
</html>"#;

    #[test]
    fn reads_pages_flows_blocks_and_lines() {
        let pages = parse_bbox_layout(SAMPLE).expect("parses");

        assert_eq!(pages.len(), 2);
        assert_eq!((pages[0].width, pages[0].height), (595.5, 842.25));
        let blocks = &pages[0].blocks;
        assert_eq!(blocks.len(), 2);
        assert_eq!(blocks[0].flow, 0);
        assert_eq!(blocks[1].flow, 1);
        let lines: Vec<&str> = blocks[0].lines.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(lines, ["CONTACT", "R&D Käyttö"]);
        assert_eq!(
            blocks[0].lines[1].bbox,
            BoundingBox {
                x0: 58.0,
                y0: 114.0,
                x1: 200.12,
                y1: 126.0
            }
        );
        assert_eq!(blocks[1].lines[0].text, "EXPERIENCE");
        assert!(pages[1].blocks.is_empty());
    }

    #[test]
    fn ignores_document_metadata() {
        let pages = parse_bbox_layout(SAMPLE).expect("parses");

        let all_text: Vec<&str> = pages
            .iter()
            .flat_map(|p| &p.blocks)
            .flat_map(|b| &b.lines)
            .map(|l| l.text.as_str())
            .collect();
        assert!(
            !all_text
                .iter()
                .any(|t| t.contains("Secret") || t.contains("Someone"))
        );
    }

    #[test]
    fn rejects_broken_output() {
        assert!(parse_bbox_layout("<doc><page width=\"x\" height=\"1\"></page></doc>").is_err());
        assert!(parse_bbox_layout("<doc><page height=\"1\"></page></doc>").is_err());
    }

    #[test]
    fn missing_tool_is_reported() {
        let options = PdfOptions {
            pdftotext: "/nonexistent/pdftotext".into(),
            ..PdfOptions::default()
        };

        let error = run_pdftotext(b"%PDF-1.5", &options).expect_err("must fail");

        assert_eq!(error, PdfParseError::ReaderMissing);
    }

    /// Runs `run_pdftotext`, retrying while Linux reports the freshly
    /// written fake tool as busy (another test may fork while the script is
    /// still open for writing, which briefly blocks running it).
    #[cfg(unix)]
    fn run_fake(options: &PdfOptions) -> Result<String, PdfParseError> {
        for _ in 0..50 {
            match run_pdftotext(b"%PDF-1.5", options) {
                Err(PdfParseError::ReaderFailed(reason)) if reason.contains("busy") => {
                    thread::sleep(Duration::from_millis(20));
                }
                other => return other,
            }
        }
        Err(PdfParseError::ReaderFailed("fake tool stayed busy".into()))
    }

    #[cfg(unix)]
    fn fake_tool(script: &str) -> tempfile::TempPath {
        use std::os::unix::fs::PermissionsExt;

        let mut file = tempfile::NamedTempFile::new().expect("temp file");
        writeln!(file, "#!/bin/sh\n{script}").expect("script written");
        let path = file.into_temp_path();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700))
            .expect("script made executable");
        path
    }

    #[cfg(unix)]
    #[test]
    fn slow_tool_is_stopped_at_the_time_limit() {
        let tool = fake_tool("exec sleep 5");
        let options = PdfOptions {
            pdftotext: tool.to_path_buf(),
            timeout: Duration::from_millis(200),
            ..PdfOptions::default()
        };

        let started = Instant::now();
        let error = run_fake(&options).expect_err("must time out");

        assert_eq!(error, PdfParseError::Timeout);
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[cfg(unix)]
    #[test]
    fn oversized_output_is_rejected() {
        let tool = fake_tool("cat >/dev/null; head -c 5000 /dev/zero");
        let options = PdfOptions {
            pdftotext: tool.to_path_buf(),
            max_output_bytes: 1000,
            ..PdfOptions::default()
        };

        let error = run_fake(&options).expect_err("must fail");

        assert_eq!(error, PdfParseError::TooMuchText);
    }

    #[cfg(unix)]
    #[test]
    fn failing_tool_means_unreadable_pdf() {
        let tool = fake_tool("cat >/dev/null; exit 1");
        let options = PdfOptions {
            pdftotext: tool.to_path_buf(),
            ..PdfOptions::default()
        };

        let error = run_fake(&options).expect_err("must fail");

        assert!(matches!(error, PdfParseError::Malformed(_)), "{error:?}");
    }
}
