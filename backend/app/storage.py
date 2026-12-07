# backend/app/storage.py
import os
import io
import time
import re
from pathlib import Path
from typing import Optional, Tuple
from PIL import Image
from .config import settings

class StorageManager:
    """
    Manages physical and network file storage for VRSEC Incubation Centre:
    - Component issue/return inspection photos
    - Hardware PCB schematics & Gerber exports
    - Research publication PDF documents
    - Student avatar images
    Supports local directories (./local_storage, D:\\Incubation_Storage) and Windows SMB network shares (\\\\10.208.x.x\\Share).
    """

    ALLOWED_CATEGORIES = {"components", "locations", "schematics", "publications", "avatars", "general", "storage"}
    IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

    def __init__(self, root_path: Optional[str] = None):
        self.root = Path(root_path or settings.STORAGE_ROOT).resolve()
        self.ensure_directories()

    def ensure_directories(self):
        """Creates required storage category directories on disk."""
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            for cat in self.ALLOWED_CATEGORIES:
                (self.root / cat).mkdir(parents=True, exist_ok=True)
            print(f"[STORAGE] Configured root storage at: {self.root}")
        except Exception as e:
            print(f"[STORAGE] Warning creating storage directories: {e}")

    def sanitize_filename(self, filename: str) -> str:
        """Sanitizes filename removing illegal path characters."""
        clean = re.sub(r'[^a-zA-Z0-9_.-]', '_', filename)
        return clean.strip("._") or "file"

    def save_upload(
        self,
        file_bytes: bytes,
        original_filename: str,
        category: str = "general",
        max_image_dim: int = 1920,
        image_quality: int = 85
    ) -> Tuple[str, int]:
        """
        Saves uploaded file into STORAGE_ROOT/{category}/.
        Images are automatically resized and compressed via Pillow.
        Returns: (relative_path, file_size_bytes)
        """
        if category not in self.ALLOWED_CATEGORIES:
            category = "general"

        safe_name = self.sanitize_filename(original_filename)
        timestamp = int(time.time() * 1000)
        ext = Path(safe_name).suffix.lower()

        target_dir = self.root / category
        target_dir.mkdir(parents=True, exist_ok=True)

        # Image optimization via Pillow
        if ext in self.IMAGE_EXTENSIONS:
            out_filename = f"{timestamp}_{Path(safe_name).stem}.jpg"
            target_path = target_dir / out_filename
            try:
                with Image.open(io.BytesIO(file_bytes)) as img:
                    # Convert to RGB (handles RGBA / transparency gracefully)
                    if img.mode in ("RGBA", "LA", "P"):
                        background = Image.new("RGB", img.size, (255, 255, 255))
                        if img.mode == "P":
                            img = img.convert("RGBA")
                        background.paste(img, mask=img.split()[-1] if len(img.split()) == 4 else None)
                        img = background
                    elif img.mode != "RGB":
                        img = img.convert("RGB")

                    # Resize if dimensions exceed threshold
                    w, h = img.size
                    if max(w, h) > max_image_dim:
                        scale = max_image_dim / float(max(w, h))
                        new_w = int(w * scale)
                        new_h = int(h * scale)
                        img = img.resize((new_w, new_h), Image.Resampling.LANCZOS)

                    # Save compressed JPEG
                    img.save(target_path, "JPEG", optimize=True, quality=image_quality)

                saved_size = target_path.stat().st_size
                relative_path = f"{category}/{out_filename}"
                print(f"[STORAGE] Compressed image {original_filename} ({len(file_bytes)}B -> {saved_size}B) saved to {relative_path}")
                return relative_path, saved_size
            except Exception as e:
                print(f"[STORAGE] Pillow compression fallback for {original_filename}: {e}")

        # Non-image files (PDFs, schematics, raw assets)
        out_filename = f"{timestamp}_{safe_name}"
        target_path = target_dir / out_filename
        with open(target_path, "wb") as f:
            f.write(file_bytes)

        saved_size = len(file_bytes)
        relative_path = f"{category}/{out_filename}"
        print(f"[STORAGE] File {original_filename} ({saved_size}B) saved to {relative_path}")
        return relative_path, saved_size

    def get_absolute_path(self, relative_path: str) -> Optional[Path]:
        return self.resolve_path(relative_path)

    def save_image(self, image_bytes: bytes, category: str, filename: str, max_dimension: int = 1920, quality: int = 85):
        return self.save_upload(
            file_bytes=image_bytes,
            original_filename=filename,
            category=category,
            max_image_dim=max_dimension,
            image_quality=quality
        )

    def save_file(self, file_bytes: bytes, category: str, filename: str):
        return self.save_upload(
            file_bytes=file_bytes,
            original_filename=filename,
            category=category
        )

    def resolve_path(self, relative_path: str) -> Optional[Path]:
        """
        Safely resolves a relative storage path with path-traversal protection.
        """
        if not relative_path:
            return None
        clean_rel = relative_path.replace("\\", "/").lstrip("/")
        full_path = (self.root / clean_rel).resolve()

        # Strict boundary guard: full_path must reside within self.root
        try:
            full_path.relative_to(self.root)
        except ValueError:
            print(f"[STORAGE SECURITY] Blocked path traversal attempt: {relative_path}")
            return None

        if full_path.exists() and full_path.is_file():
            return full_path
        return None

    def delete_file(self, relative_path: str) -> bool:
        """Deletes a file given its relative path."""
        p = self.resolve_path(relative_path)
        if p and p.exists():
            try:
                p.unlink()
                return True
            except Exception:
                return False
        return False

# Global storage instance
storage_manager = StorageManager()
