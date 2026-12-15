from app.services.summary_service import (
    chunk_subtitle_text,
    compute_highlight_count,
    parse_summary_payload,
)


def test_parse_summary_json_and_strip_boilerplate():
    raw = """```json
    {
      "teaser": "这是一个切片，演示了3分钟搭好聚合站",
      "summary": "主要记录了用 FastAPI 和 React 快速构建视频聚合平台的全过程，重点解决了 B 站 Cookie 续期。",
      "highlights": [
        {"time": "01:05", "text": "配置多主题包含与排除规则"},
        {"time": "05:30", "text": "扫码自动获取 refresh_token"}
      ],
      "tags": ["FastAPI", "B站", "AI总结"]
    }
    ```"""
    teaser, summary, highlights, tags = parse_summary_payload(raw, default_page=1, max_highlights=5)
    assert not summary.startswith("主要记录了")
    assert len(highlights) == 2
    assert highlights[0]["seconds"] == 65
    assert highlights[1]["time"] == "05:30"
    assert tags == ["FastAPI", "B站", "AI总结"]
    assert teaser


def test_chunk_subtitle_preserves_lines():
    lines = [f"[00:{i:02d}] 第 {i} 行字幕内容测试" for i in range(60)]
    text = "\n".join(lines)
    chunks = chunk_subtitle_text(text, max_chars=250)
    assert len(chunks) > 2
    assert "\n".join(chunks) == text
    assert compute_highlight_count(900) >= 5
