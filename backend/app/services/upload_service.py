from __future__ import annotations

import re
import uuid
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.complaint import Complaint, ComplaintAttachment

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "application/octet-stream"}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
EXTENSION_FOR_TYPE = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
SAFE_FILENAME = re.compile(r"[^A-Za-z0-9._ -]")
MAGIC_BYTES = {
    "image/jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
    "image/png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda data: len(data) >= 12 and data[0:4] == b"RIFF" and data[8:12] == b"WEBP",
}


def max_upload_bytes() -> int:
    return settings.max_upload_mb * 1024 * 1024


def _safe_display_name(filename: str | None) -> str:
    name = Path(filename or "photo").name
    cleaned = SAFE_FILENAME.sub("_", name).strip(" ._")
    return (cleaned or "photo")[:255]


def detect_image_type(data: bytes) -> str | None:
    for content_type, check in MAGIC_BYTES.items():
        if check(data):
            return content_type
    return None


async def save_uploads(
    files: list[UploadFile],
    complaint: Complaint,
    user_id: int,
    db: Session,
) -> list[ComplaintAttachment]:
    files = [file for file in files if file is not None and file.filename]
    if not files:
        return []
    if len(files) > settings.max_attachments:
        raise AppError(
            422,
            f"You can attach at most {settings.max_attachments} photographs.",
            "too_many_attachments",
        )

    settings.upload_path.mkdir(parents=True, exist_ok=True)
    saved_paths: list[Path] = []
    attachments: list[ComplaintAttachment] = []
    limit = max_upload_bytes()

    try:
        for upload in files:
            display_name = _safe_display_name(upload.filename)
            extension = Path(display_name).suffix.lower()
            if extension not in ALLOWED_EXTENSIONS:
                raise AppError(
                    415,
                    "Only JPG, PNG and WebP photographs are allowed.",
                    "unsupported_file_type",
                )

            declared = (upload.content_type or "").lower().strip()
            if declared == "image/jpg":
                declared = "image/jpeg"
            if declared not in ALLOWED_CONTENT_TYPES:
                raise AppError(
                    415,
                    "Only JPG, PNG and WebP photographs are allowed.",
                    "unsupported_file_type",
                )

            data = await upload.read(limit + 1)
            if not data:
                raise AppError(422, "The uploaded photograph is empty.", "empty_file")
            if len(data) > limit:
                raise AppError(
                    413,
                    f"Each photograph must be {settings.max_upload_mb} MB or smaller.",
                    "file_too_large",
                )

            detected = detect_image_type(data)
            if detected is None:
                raise AppError(
                    415,
                    "The file content is not a valid JPG, PNG or WebP image.",
                    "invalid_image",
                )
            if declared != "application/octet-stream" and declared != detected:
                raise AppError(
                    415,
                    "The file type does not match its content.",
                    "mime_mismatch",
                )
            expected_extensions = {
                "image/jpeg": {".jpg", ".jpeg"},
                "image/png": {".png"},
                "image/webp": {".webp"},
            }[detected]
            if extension not in expected_extensions:
                raise AppError(
                    415,
                    "The file extension does not match its content.",
                    "extension_mismatch",
                )

            storage_key = f"{uuid.uuid4().hex}{EXTENSION_FOR_TYPE[detected]}"
            destination = attachment_path(storage_key)
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open("xb") as handle:
                handle.write(data)
            saved_paths.append(destination)

            attachment = ComplaintAttachment(
                complaint=complaint,
                storage_key=storage_key,
                original_filename=display_name,
                content_type=detected,
                size_bytes=len(data),
                uploaded_by=user_id,
            )
            db.add(attachment)
            attachments.append(attachment)

        db.flush()
        return attachments
    except Exception:
        for path in saved_paths:
            path.unlink(missing_ok=True)
        raise


def delete_attachments(attachments: list[ComplaintAttachment]) -> None:
    for attachment in attachments:
        try:
            attachment_path(attachment.storage_key).unlink(missing_ok=True)
        except OSError:
            pass


def attachment_path(storage_key: str) -> Path:
    root = settings.upload_path
    candidate = (root / storage_key).resolve()
    if not candidate.is_relative_to(root):
        raise AppError(404, "Attachment not found.", "not_found")
    return candidate
