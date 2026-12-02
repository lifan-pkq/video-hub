"""智能剪辑：抖音一键成片，以及手动切点、精彩保留、按时间线导出。"""

from typing import Literal

from fastapi import APIRouter
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from engine.schemas import Suggestion
from app.jobs import create, get, submit
from app.services.douyin_flow import (
    download_name,
    pack_file,
    produce_douyin,
    reburn_short,
    send_to_library,
    short_file,
)
from app.services.text_enhance import disabled_settings
from app.services.edit_flow import analyze_videos, build_highlight, export_clips, plan_suggestions
from app.services.videos import fetch

router = APIRouter(prefix="/api/edit", tags=["edit"])


class AnalyzeBody(BaseModel):
    video_ids: list[int] = Field(min_length=1, max_length=12)
    silence_db: float = -32
    min_silence: float = Field(default=0.45, ge=0.2, le=5)
    min_black: float = Field(default=0.3, ge=0.15, le=5)
    scene_threshold: float = Field(default=0.3, ge=0.05, le=0.8)


class PlanBody(BaseModel):
    video_id: int
    suggestions: list[Suggestion]
    instruction: str = ""
    use_llm: bool = False


class ExportClip(BaseModel):
    video_id: int = 0
    start: float = Field(default=0, ge=0)
    end: float = Field(default=0, ge=0)
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    freeze: float = Field(default=0.0, ge=0, le=30)
    kind: Literal["video", "image"] = "video"
    image_id: int = 0
    image_name: str = ""
    video_name: str = ""
    overlay: bool = False
    title: str = ""

    model_config = {"extra": "ignore"}


class ExportBody(BaseModel):
    title: str = "剪辑成片"
    clips: list[ExportClip] = Field(min_length=1, max_length=40)


class HighlightSource(BaseModel):
    video_id: int
    duration: float = 0
    title: str = ""
    segments: list[dict] = Field(default_factory=list)
    scenes: list = Field(default_factory=list)
    silence: list[dict] = Field(default_factory=list)
    black: list[dict] = Field(default_factory=list)
    frames: list[dict] = Field(default_factory=list)
    suggestions: list[dict] = Field(default_factory=list)

    model_config = {"extra": "ignore"}


class HighlightBody(BaseModel):
    videos: list[HighlightSource] = Field(min_length=1, max_length=12)
    instruction: str = ""
    use_llm: bool = True


class ChenzeStyleBody(BaseModel):
    display_name: str = ""
    douyin_id: str = ""
    homepage_url: str = ""
    column: Literal["", "综艺", "评审", "游戏", "通用保真"] = ""
    max_seconds: float | None = Field(default=None, ge=1, le=600)
    low_res: bool = False


class TextEnhanceBody(BaseModel):
    enabled: bool = False
    captions: bool = True
    title_text: str = ""
    style: Literal["outline", "plain", "yellow"] = "outline"
    fade: bool = False
    emphasis: Literal["none", "fade", "pop"] = "none"


class DouyinProduceBody(BaseModel):
    video_id: int
    instruction: str = ""
    max_clips: int = Field(default=0, ge=0, le=10)
    layout: Literal["interview", "podcast", "original"] = "interview"
    chenze_style: bool = False
    chenze: ChenzeStyleBody | None = None
    text_enhance: TextEnhanceBody | None = None
    source_captions: Literal["unknown", "burned_in", "none", "transcribe"] | None = None
    max_seconds: float | None = Field(default=None, ge=5, le=90)


class CaptionCueBody(BaseModel):
    start: float
    end: float
    text: str = ""


class ReburnBody(BaseModel):
    cues: list[CaptionCueBody] = Field(default_factory=list, max_length=80)
    title_text: str | None = None
    source_captions: Literal["unknown", "burned_in", "none", "transcribe"] | None = None


def _chenze_payload(body: DouyinProduceBody) -> dict:
    if body.chenze is None:
        return {
            "display_name": "",
            "douyin_id": "",
            "homepage_url": "",
            "column": "",
            "max_seconds": None,
            "low_res": False,
        }
    return body.chenze.model_dump()


class DouyinLibraryBody(BaseModel):
    indexes: list[int] = Field(default_factory=list, max_length=10)


@router.post("/douyin")
def douyin_produce(body: DouyinProduceBody):
    """从素材库一条原片生成多条竖屏短视频。不发布，只给预览、下载和入库。"""
    fetch(body.video_id)
    instruction = body.instruction.strip()[:400]
    chenze = _chenze_payload(body)
    text_enhance = body.text_enhance.model_dump() if body.text_enhance else disabled_settings()
    stored = {
        "video_id": body.video_id,
        "instruction": instruction,
        "max_clips": body.max_clips,
        "layout": body.layout,
        "chenze_style": body.chenze_style,
        "chenze": chenze,
        "text_enhance": text_enhance,
    }
    if body.source_captions:
        stored["source_captions"] = body.source_captions
    if body.max_seconds is not None:
        stored["max_seconds"] = body.max_seconds
    job = create(
        "edit.douyin",
        "抖音成片",
        stored,
    )
    return submit(
        job,
        lambda job_id: produce_douyin(
            job_id,
            body.video_id,
            instruction,
            body.max_clips,
            layout=body.layout,
            chenze_style=body.chenze_style,
            chenze_options=chenze,
            text_enhance=text_enhance,
            source_captions=body.source_captions,
            max_seconds=body.max_seconds,
        ),
    )


@router.get("/douyin/{job_id}/shorts/{index}/file")
def douyin_short_video(job_id: str, index: int, download: int = 0):
    path = short_file(job_id, index)
    return FileResponse(
        path,
        media_type="video/mp4",
        filename=download_name(job_id, index) if download else path.name,
        content_disposition_type="attachment" if download else "inline",
    )


@router.get("/douyin/{job_id}/shorts/{index}/cover")
def douyin_short_cover(job_id: str, index: int):
    path = short_file(job_id, index, cover=True)
    return FileResponse(path, media_type="image/jpeg", filename=download_name(job_id, index, cover=True))


@router.get("/douyin/{job_id}/shorts/{index}/pack")
def douyin_short_pack(job_id: str, index: int):
    path = short_file(job_id, index, kit=True)
    return FileResponse(
        path,
        media_type="application/zip",
        filename=download_name(job_id, index, kit=True),
    )


@router.get("/douyin/{job_id}/shorts/{index}/srt")
def douyin_short_srt(job_id: str, index: int):
    path = short_file(job_id, index, srt=True)
    return FileResponse(path, media_type="application/x-subrip", filename=f"{int(index):02d}-captions.srt")


@router.post("/douyin/{job_id}/shorts/{index}/reburn")
def douyin_reburn(job_id: str, index: int, body: ReburnBody):
    """按校对后的口播字幕重烧这一条。旁注仍是编辑说明，不是原话。"""
    return reburn_short(
        job_id,
        index,
        [item.model_dump() for item in body.cues],
        title_text=body.title_text,
        source_captions=body.source_captions,
    )


@router.get("/douyin/{job_id}/pack")
def douyin_pack(job_id: str):
    path = pack_file(job_id)
    return FileResponse(path, media_type="application/zip", filename="douyin-shorts.zip")


@router.post("/douyin/{job_id}/library")
def douyin_library(job_id: str, body: DouyinLibraryBody):
    return send_to_library(job_id, body.indexes)


@router.post("/douyin/{job_id}/retry")
def douyin_retry(job_id: str):
    """用失败或已取消任务里记下的原片和提示，再开一条成片任务。"""
    from engine.errors import EngineError

    previous = get(job_id)
    if previous.get("kind") != "edit.douyin":
        raise EngineError("这不是抖音成片任务", code="job", status=404)
    if previous.get("status") in {"pending", "running"}:
        raise EngineError(
            "这条还在生成",
            code="busy",
            action="等它结束，或先取消，再重试。",
            status=409,
        )
    payload = previous.get("input") if isinstance(previous.get("input"), dict) else {}
    try:
        video_id = int(payload.get("video_id") or 0)
    except (TypeError, ValueError):
        video_id = 0
    if video_id <= 0:
        raise EngineError("原任务没有原片编号，无法重试", code="input", action="回到智能剪辑重新选一条原片。", status=400)
    fetch(video_id)
    instruction = str(payload.get("instruction") or "").strip()[:400]
    try:
        max_clips = int(payload.get("max_clips") or 0)
    except (TypeError, ValueError):
        max_clips = 0
    layout = payload.get("layout") if payload.get("layout") in {"interview", "podcast", "original"} else "interview"
    chenze_style = bool(payload.get("chenze_style"))
    chenze = payload.get("chenze") if isinstance(payload.get("chenze"), dict) else {}
    text_enhance = payload.get("text_enhance") if isinstance(payload.get("text_enhance"), dict) else disabled_settings()
    source_captions = payload.get("source_captions") if payload.get("source_captions") in {
        "unknown", "burned_in", "none", "transcribe",
    } else None
    confirmed_cues = payload.get("confirmed_cues") if isinstance(payload.get("confirmed_cues"), list) else None
    stored = {
        "video_id": video_id,
        "instruction": instruction,
        "max_clips": max_clips,
        "layout": layout,
        "chenze_style": chenze_style,
        "chenze": chenze,
        "text_enhance": text_enhance,
        "retry_of": previous["id"],
    }
    if source_captions:
        stored["source_captions"] = source_captions
    try:
        retry_limit = float(payload["max_seconds"]) if payload.get("max_seconds") not in (None, "") else None
    except (TypeError, ValueError):
        retry_limit = None
    if retry_limit is not None:
        stored["max_seconds"] = retry_limit
    if confirmed_cues:
        stored["confirmed_cues"] = confirmed_cues
    job = create(
        "edit.douyin",
        "抖音成片",
        stored,
    )
    return submit(
        job,
        lambda new_id: produce_douyin(
            new_id,
            video_id,
            instruction,
            max_clips,
            layout=layout,
            chenze_style=chenze_style,
            chenze_options=chenze,
            text_enhance=text_enhance,
            source_captions=source_captions,
            confirmed_cues=confirmed_cues,
            max_seconds=retry_limit,
        ),
    )


@router.post("/analyze")
def analyze(body: AnalyzeBody):
    for video_id in body.video_ids:
        fetch(video_id)
    job = create("edit.analyze", "分析切点", {"video_ids": list(body.video_ids)})

    def run(job_id: str) -> None:
        analyze_videos(
            job_id,
            body.video_ids,
            silence_db=body.silence_db,
            min_silence=body.min_silence,
            min_black=body.min_black,
            scene_threshold=body.scene_threshold,
        )

    return submit(job, run)


@router.post("/plan")
def plan(body: PlanBody):
    return plan_suggestions(
        body.video_id,
        [item.model_dump() for item in body.suggestions],
        instruction=body.instruction,
        use_llm=body.use_llm,
    )


@router.post("/highlight")
def highlight(body: HighlightBody):
    for item in body.videos:
        fetch(item.video_id)
    return build_highlight(
        [item.model_dump() for item in body.videos],
        instruction=body.instruction,
        use_llm=body.use_llm,
    )


@router.post("/export")
def export(body: ExportBody):
    clips = [item.model_dump() for item in body.clips]
    title = body.title.strip()[:80] or "剪辑成片"
    for clip in clips:
        video_id = int(clip.get("video_id") or 0)
        if clip.get("kind") == "image" or video_id <= 0:
            continue
        fetch(video_id)
    job = create("edit.export", "导出成片", {"title": title, "clips": clips})
    return submit(job, lambda job_id: export_clips(job_id, title, clips))


@router.post("/concat")
def concat(body: ExportBody):
    """旧路径别名。新页面走 /export。"""
    return export(body)
