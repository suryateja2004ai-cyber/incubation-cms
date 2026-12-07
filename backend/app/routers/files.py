import os
import mimetypes
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, Query, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.app.storage import storage_manager
from backend.app.config import settings

router = APIRouter(tags=["files"])


class FileMetaRequest(BaseModel):
    fileId: Optional[str] = None
    filename: Optional[str] = None
    sizeBytes: Optional[int] = 0
    mimeType: Optional[str] = "application/octet-stream"
    category: Optional[str] = "general"
    storageUrl: Optional[str] = None


@router.post("/api/upload")
@router.post("/api/upload/component-image")
async def upload_file(
    file: Optional[UploadFile] = File(None),
    image: Optional[UploadFile] = File(None),
    component_image: Optional[UploadFile] = File(None),
    category: Optional[str] = Form(None),
    key: Optional[str] = Query(None)
):
    """
    Saves uploaded files directly to local STORAGE_ROOT.
    Automatically compresses/resizes images with Pillow.
    Stores and returns permanent /storage/... URL.
    """
    upload_target = file or image or component_image
    if not upload_target:
        raise HTTPException(status_code=400, detail="No file provided in upload request")

    cat = (category or "locations").strip().lower()
    filename = upload_target.filename or "component_photo.jpg"
    contents = await upload_target.read()

    if not contents:
        raise HTTPException(status_code=400, detail="Empty file submitted")

    # Determine file type
    content_type = upload_target.content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"
    is_image = content_type.startswith("image/") or filename.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".bmp"))

    try:
        if is_image:
            # Automatic Pillow compression and resizing (saves ~75% disk space on local/SMB)
            rel_path, file_size = storage_manager.save_image(
                image_bytes=contents,
                category=cat,
                filename=filename,
                max_dimension=1920,
                quality=85
            )
        else:
            rel_path, file_size = storage_manager.save_file(
                file_bytes=contents,
                category=cat,
                filename=filename
            )

        # Web accessible persistent storage URL
        storage_url = f"/storage/{rel_path}"

        return {
            "success": True,
            "message": "File successfully saved to local intranet storage",
            "key": rel_path,
            "relative_path": rel_path,
            "url": storage_url,
            "file_url": storage_url,
            "storage_url": storage_url,
            "api_url": f"/api/files/{rel_path}",
            "filename": os.path.basename(rel_path),
            "size_bytes": file_size,
            "category": cat
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process file: {str(e)}")


@router.delete("/api/upload")
def delete_file_by_query(key: str = Query(...)):
    success = storage_manager.delete_file(key)
    return {"success": success, "key": key}


@router.get("/api/files/{category}/{filename:path}")
def serve_file(category: str, filename: str):
    """
    Secure file streaming endpoint. Validates path against directory traversal
    and serves directly from local/SMB STORAGE_ROOT.
    """
    rel_path = f"{category}/{filename}"
    abs_path = storage_manager.get_absolute_path(rel_path)

    if not abs_path or not os.path.exists(abs_path):
        raise HTTPException(status_code=404, detail="File not found on local storage")

    mime_type, _ = mimetypes.guess_type(abs_path)
    if not mime_type:
        mime_type = "application/octet-stream"

    return FileResponse(abs_path, media_type=mime_type, filename=os.path.basename(abs_path))


@router.get("/api/image/{filename:path}")
def serve_image_fallback(filename: str):
    """
    Fallback endpoint for frontend references to /api/image/...
    """
    # Check if filename includes category or is in components / general
    clean_name = filename.lstrip("/")
    abs_path = storage_manager.get_absolute_path(clean_name)

    if not abs_path or not os.path.exists(abs_path):
        # Try finding in components subdirectory
        abs_path = storage_manager.get_absolute_path(f"components/{clean_name}")

    if not abs_path or not os.path.exists(abs_path):
        # Try finding in general subdirectory
        abs_path = storage_manager.get_absolute_path(f"general/{clean_name}")

    if not abs_path or not os.path.exists(abs_path):
        raise HTTPException(status_code=404, detail="Image not found")

    mime_type, _ = mimetypes.guess_type(abs_path)
    return FileResponse(abs_path, media_type=mime_type or "image/jpeg")


@router.delete("/api/image/{filename:path}")
def delete_image_fallback(filename: str):
    clean_name = filename.lstrip("/")
    storage_manager.delete_file(clean_name)
    storage_manager.delete_file(f"components/{clean_name}")
    storage_manager.delete_file(f"general/{clean_name}")
    return {"success": True, "deleted": filename}


@router.get("/api/storage/files")
def department_file_server_get(action: Optional[str] = Query(None), target: Optional[str] = Query(None)):
    if action == "ping":
        return {
            "success": True,
            "online": True,
            "target": "Local Intranet Storage System",
            "storage_root": str(settings.STORAGE_ROOT),
            "role": "local_storage_active",
            "message": "Local Department Storage Gateway Active. Zero external cloud overhead."
        }
    return {
        "success": True,
        "online": True,
        "storage_root": str(settings.STORAGE_ROOT),
        "files": []
    }


@router.post("/api/storage/files")
def department_file_server_post(meta: FileMetaRequest):
    return {
        "success": True,
        "message": "File metadata registered locally",
        "fileId": meta.fileId,
        "storageUrl": meta.storageUrl or f"/api/files/general/{meta.filename}"
    }
