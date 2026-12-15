from app.providers.bilibili.auth import (
    _render_qr_data_uri,
    generate_correspond_path,
    parse_bili_cookie_input,
)
from app.providers.bilibili.provider import (
    BilibiliProvider,
    format_segments_to_timeline,
    parse_duration_to_seconds,
)
from app.providers.bilibili.wbi import derive_mixin_key, sign_wbi_params
from app.providers.base import TranscriptSegment


def test_wbi_mixin_and_signing():
    img_key = "7cd084941338484aae1ad9425b84077c"
    sub_key = "4932caff0ff746eab6f01bf08b70ac45"
    mixin = derive_mixin_key(img_key, sub_key)
    assert len(mixin) == 32
    assert mixin == "ea1db124af3c7062474693fa704f4ff8"

    signed = sign_wbi_params({"keyword": "电饭宝", "page": 1}, mixin, wts=1700000000)
    assert signed["wts"] == "1700000000"
    assert len(signed["w_rid"]) == 32


def test_correspond_path_generation():
    hex_str = generate_correspond_path(1700000000000)
    # 1024-bit RSA OAEP ciphertext = 128 bytes = 256 hex chars
    assert len(hex_str) == 256
    bytes.fromhex(hex_str)


def test_qr_svg_rendering():
    uri = _render_qr_data_uri("https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1")
    assert uri.startswith("data:image/svg+xml;base64,")
    assert len(uri) > 100


def test_cookie_parser_all_formats():
    # Header format
    c1 = parse_bili_cookie_input("SESSDATA=abc123; bili_jct=xyz789; DedeUserID=42")
    assert c1 == {"SESSDATA": "abc123", "bili_jct": "xyz789", "DedeUserID": "42"}

    # JSON array format
    c2 = parse_bili_cookie_input(
        '[{"domain":".bilibili.com","name":"SESSDATA","value":"s1"},{"domain":".example.com","name":"bad","value":"x"}]'
    )
    assert c2 == {"SESSDATA": "s1"}

    # Netscape format
    netscape = "# Netscape HTTP Cookie File\n.bilibili.com\tTRUE\t/\tTRUE\t0\tSESSDATA\tnet_val\n"
    c3 = parse_bili_cookie_input(netscape)
    assert c3 == {"SESSDATA": "net_val"}


def test_bilibili_links_and_duration():
    provider = BilibiliProvider()
    assert parse_duration_to_seconds("12:34") == 754
    assert parse_duration_to_seconds("1:02:03") == 3723
    assert (
        provider.build_deep_link("BV1ab411c7mD", {"page_no": 2}, seconds=95)
        == "https://www.bilibili.com/video/BV1ab411c7mD?p=2&t=95"
    )
    assert "bvid=BV1ab411c7mD" in provider.build_embed_url("BV1ab411c7mD", {"page_no": 1}, seconds=30)

    timeline = format_segments_to_timeline(
        [TranscriptSegment(start_sec=65.2, end_sec=68.0, text="这里非常精彩")]
    )
    assert timeline == "[01:05] 这里非常精彩"
