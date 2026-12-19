"""The site's app.js source as one text: generator/site-template/app/NN-*.js joined in order,
exactly what build.py writes to site/app.js. Tests read this instead of a single template file."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

from common import APP_PARTS_DIR, app_parts, app_source  # noqa: E402

__all__ = ["APP_PARTS_DIR", "app_parts", "app_source"]
