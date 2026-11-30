"""FastAPI entrypoint — initializes SQLite, loads persisted settings, starts ScannerEngine,
and serves built frontend SPA in production deployment."""
import logging
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.config import settings
from app.db import init_db, load_kv
from app.scanner.engine import ScannerEngine
from app.api.routes import router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")

engine = ScannerEngine()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    saved = await load_kv("settings")
    migrated = await load_kv("all_coins_v2")
    if saved:
        th = saved.pop("thresholds", None)
        for k, v in saved.items():
            if hasattr(settings, k):
                setattr(settings, k, v)
        if th:
            for k, v in th.items():
                if hasattr(settings.thresholds, k):
                    setattr(settings.thresholds, k, int(v))
    if not migrated:
        if settings.scan_limit == 60:
            settings.scan_limit = 0
        from app.db import save_kv
        await save_kv("all_coins_v2", {"done": True})
    await engine.start()
    yield
    await engine.stop()


app = FastAPI(title="Binance Crypto Intelligence Scanner", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)

_STATIC_CANDIDATES = [
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "static")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist")),
]
DIST_DIR = next((d for d in _STATIC_CANDIDATES if os.path.isfile(os.path.join(d, "index.html"))), None)
if DIST_DIR:
    assets_dir = os.path.join(DIST_DIR, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        no_cache = {"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"}
        if full_path:
            candidate = os.path.join(DIST_DIR, full_path)
            if os.path.isfile(candidate):
                return FileResponse(candidate, headers=no_cache)
            # Directory URLs ("/terminal/") resolve to their index.html instead of
            # falling through to the SPA. Vite's dev server does this; FastAPI does not.
            if os.path.isdir(candidate):
                index = os.path.join(candidate, "index.html")
                if os.path.isfile(index):
                    return FileResponse(index, headers=no_cache)
        return FileResponse(os.path.join(DIST_DIR, "index.html"), headers=no_cache)
