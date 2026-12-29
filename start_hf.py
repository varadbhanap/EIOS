"""
Startup script for EIOS on Hugging Face Spaces (Docker).

Downloads missing runtime data/model/PDF assets from a Hugging Face Dataset
repository (configured via HF_DATASET_REPO, optional HF_TOKEN for private
datasets), then replaces itself with uvicorn listening on PORT (default 7860).

Supports files uploaded either at the dataset repo root (e.g.
`enterprise_data.db`) or inside matching folders (`data/enterprise_data.db`).
"""

import os
import sys

ASSETS = [
    ("data/enterprise_data.db", True),
    ("models/risk_model.txt", True),
    ("models/feature_config.json", True),
    ("docs/ANNUALREPORTFORFY2024-25.pdf", False),
]


def _download_asset(repo_id: str, dest: str, token: str | None, required: bool) -> None:
    from huggingface_hub import hf_hub_download
    from huggingface_hub.utils import EntryNotFoundError

    basename = os.path.basename(dest)
    dest_dir = os.path.dirname(dest) or "."
    os.makedirs(dest_dir, exist_ok=True)

    # Try nested path first (e.g. data/enterprise_data.db), then flat root filename.
    candidates = [
        (dest, "."),
        (basename, dest_dir),
    ]

    for filename, local_dir in candidates:
        try:
            print(f"[start_hf] Downloading {filename} from dataset '{repo_id}'...")
            hf_hub_download(
                repo_id=repo_id,
                filename=filename,
                repo_type="dataset",
                local_dir=local_dir,
                token=token,
            )
            print(f"[start_hf] Ready: {dest}")
            return
        except EntryNotFoundError:
            continue

    level = "ERROR" if required else "WARNING"
    print(f"[start_hf] {level}: '{dest}' (or '{basename}') not found in dataset '{repo_id}'.")


def ensure_assets() -> None:
    for folder in ("data", "models", "docs", "logs"):
        os.makedirs(folder, exist_ok=True)

    missing = [(path, req) for path, req in ASSETS if not os.path.exists(path)]
    if not missing:
        return

    repo_id = os.environ.get("HF_DATASET_REPO", "").strip()
    if not repo_id:
        missing_names = ", ".join(p for p, _ in missing)
        print(
            f"[start_hf] WARNING: Missing files ({missing_names}) and HF_DATASET_REPO is not set. "
            "Set HF_DATASET_REPO in Space Settings -> Variables/Secrets to download them automatically."
        )
        return

    token = os.environ.get("HF_TOKEN", "").strip() or None
    for dest, required in missing:
        try:
            _download_asset(repo_id, dest, token, required)
        except Exception as exc:
            print(f"[start_hf] ERROR downloading {dest}: {exc}")


def main() -> None:
    ensure_assets()
    port = os.environ.get("PORT", "7860").strip() or "7860"
    print(f"[start_hf] Starting uvicorn on 0.0.0.0:{port}")
    os.execvp(
        sys.executable,
        [sys.executable, "-m", "uvicorn", "api:app", "--host", "0.0.0.0", "--port", port],
    )


if __name__ == "__main__":
    main()
