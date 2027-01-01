from __future__ import annotations

import contextlib
import http.server
import threading
import urllib.error
import urllib.request
from pathlib import Path

from scripts.spa_static_server import build_spa_handler


@contextlib.contextmanager
def _server(root: Path):
    handler = build_spa_handler(root)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()


def _get(url: str) -> tuple[int, str]:
    with urllib.request.urlopen(url, timeout=5) as response:
        return response.status, response.read().decode("utf-8")


def test_spa_static_server_serves_index_for_oidc_callback_route(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<app-root></app-root>", encoding="utf-8")

    with _server(tmp_path) as base_url:
        status, body = _get(f"{base_url}/oidc-callback?state=s&code=c")

    assert status == 200
    assert "<app-root></app-root>" in body


def test_spa_static_server_keeps_missing_assets_as_404(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<app-root></app-root>", encoding="utf-8")

    with _server(tmp_path) as base_url:
        try:
            _get(f"{base_url}/missing.js")
        except urllib.error.HTTPError as exc:
            assert exc.code == 404
        else:
            raise AssertionError("missing asset unexpectedly returned success")


def test_spa_static_server_denies_external_links(tmp_path: Path) -> None:
    root = tmp_path / "dist"
    root.mkdir()
    (root / "index.html").write_text("app", encoding="utf-8")
    outside = tmp_path / "outside.txt"
    outside.write_text("outside", encoding="utf-8")
    (root / "alias.txt").symlink_to(outside)
    (root / "assets").symlink_to(tmp_path, target_is_directory=True)
    (root / "nested").mkdir()
    (root / "nested/index.html").symlink_to(outside)

    def denied(url: str) -> None:
        try:
            _get(url)
        except urllib.error.HTTPError as error:
            assert error.code == 404
            assert b"outside" not in error.read()
        else:
            raise AssertionError(url)

    with _server(root) as base_url:
        for path in ("/alias.txt", "/%61lias.txt", "/assets%2foutside.txt", "/nested/"):
            denied(base_url + path)
        assert _get(base_url + "/projects/one") == (200, "app")
        (root / "index.html").unlink()
        (root / "index.html").symlink_to(outside)
        denied(base_url + "/projects/two")
