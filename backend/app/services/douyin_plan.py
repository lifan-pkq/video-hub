"""抖音竖屏短视频的选段、文案和画幅计算。

这里只做纯函数：不读模型、不调 ffmpeg。任务编排在 douyin_flow，渲染在 douyin_render。
"""

from __future__ import annotations

import math
import re

from app.config import douyin_settings
from app.services.ai_edit import (
    AIResponseError,
    AIServiceError,
    _format_segment,
    _request_ai,
    chunk_segments,
)

from app.services.douyin_frame import (
    crop_origin,
    native_output_size,
    normalize_layout,
    output_size_for,
    portrait_crop_size,
    vertical_filter,
)


def clip_budget(duration: float, cap: int | None = None) -> int:
    """原片越长，候选短视频越多，最多 10 条。大约每 70 秒素材一条。"""
    settings = douyin_settings()
    limit = settings["max_clips"] if cap is None else int(cap)
    limit = max(1, min(settings["max_clips"], limit or settings["max_clips"]))
    if not math.isfinite(duration) or duration < 20:
        return 1
    return max(1, min(limit, int(duration // 70) or 1))


def effective_bounds(
    duration: float,
    min_seconds: float | None = None,
    max_seconds: float | None = None,
    *,
    strict_max: bool = False,
) -> tuple[float, float]:
    settings = douyin_settings()
    min_len = float(settings["min_seconds"] if min_seconds is None else min_seconds)
    max_len = float(settings["max_seconds"] if max_seconds is None else max_seconds)
    if strict_max and max_len < min_len:
        min_len = max_len
    if duration < min_len:
        min_len = max(5.0, float(duration))
    if max_len < min_len:
        if strict_max:
            min_len = max_len
        else:
            max_len = min_len
    return min_len, max_len


def requested_limits(instruction: str) -> tuple[float | None, int | None]:
    """读出「不超过 N 秒」和「只生成 N 条」。没写就返回 None，不改默认选段。"""
    text = instruction or ""
    seconds: list[float] = []
    for match in re.finditer(
        r"(?:不超过|不多于|至多|最多|短于|小于)\s*(\d+(?:\.\d+)?)\s*秒",
        text,
    ):
        seconds.append(float(match.group(1)))
    for match in re.finditer(r"(\d+(?:\.\d+)?)\s*秒\s*(?:以内|以下|之内)", text):
        seconds.append(float(match.group(1)))
    max_seconds = min(seconds) if seconds else None
    if re.search(r"只(?:生成)?一条|只要一条|仅一条", text):
        return max_seconds, 1
    counts = [int(item) for item in re.findall(r"(?:只生成|只要|仅生成|仅要)\s*(\d+)\s*条", text)]
    count = min(counts) if counts else None
    if count is not None:
        count = max(1, min(10, count))
    return max_seconds, count


def _sentence_start(start: float, segments: list[dict]) -> float:
    """严格时长从句首起算。起点落在句中时退回这句的开头，不从半句开始。"""
    containing = None
    upcoming = None
    for item in segments:
        seg_start = _finite(item.get("start"))
        seg_end = _finite(item.get("end"))
        if seg_start is None:
            continue
        if seg_start <= start + 0.05 and (seg_end is None or seg_end > start):
            containing = seg_start
        elif seg_start > start and upcoming is None:
            upcoming = seg_start
    if containing is not None:
        return containing
    if upcoming is not None:
        return upcoming
    return start


def sentence_end_within(start: float, segments: list[dict], max_len: float, *, minimum: float = 3.0) -> float | None:
    """只接受落在句尾、并且不超过上限的结束点。没有这样的句尾就返回 None，不在句中切开。"""
    legal = []
    for item in segments:
        end = _finite(item.get("end"))
        if end is None or end <= start + 0.4 or end - start > max_len + 1e-6:
            continue
        if end - start + 1e-6 < minimum:
            continue
        legal.append(end)
    return max(legal) if legal else None


def _finite(value) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number


def _nearest(values: list[float], target: float, window: float) -> float | None:
    best = None
    best_dist = window
    for value in values:
        dist = abs(value - target)
        if dist <= best_dist:
            best = value
            best_dist = dist
    return best


def text_in_range(segments: list[dict], start: float, end: float) -> str:
    parts = []
    for segment in segments:
        seg_start = _finite(segment.get("start"))
        seg_end = _finite(segment.get("end"))
        if seg_start is None or seg_end is None or seg_end <= start or seg_start >= end:
            continue
        text = str(segment.get("text") or "").strip()
        if text:
            parts.append(text)
    return re.sub(r"\s+", " ", " ".join(parts)).strip()


def fit_clip(
    start: float,
    end: float,
    segments: list[dict],
    duration: float,
    min_len: float,
    max_len: float,
    *,
    strict_max: bool = False,
) -> tuple[float, float] | None:
    """把模型给的区间吸到邻近句首句尾，并收进目标时长。

    strict_max 时，放不进上限的句子整段放弃，不在句中截断。
    """
    if strict_max:
        start = _sentence_start(start, segments)
        snapped = sentence_end_within(start, segments, max_len, minimum=min(3.0, max_len))
        if snapped is None:
            return None
        snapped = min(duration, snapped)
        if snapped - start < 3 and max_len >= 3:
            return None
        return round(max(0.0, start), 2), round(snapped, 2)
    starts = [float(item["start"]) for item in segments if _finite(item.get("start")) is not None]
    ends = [float(item["end"]) for item in segments if _finite(item.get("end")) is not None]
    snapped_start = _nearest(starts, start, 1.4)
    snapped_end = _nearest(ends, end, 1.4)
    if snapped_start is not None and snapped_start < end - 3:
        start = snapped_start
    if snapped_end is not None and snapped_end > start + 3:
        end = snapped_end
    start = max(0.0, min(duration, start))
    end = max(0.0, min(duration, end))
    if end - start > max_len:
        candidates = [item for item in ends if start + min_len - 0.2 <= item <= start + max_len + 0.05]
        end = max(candidates) if candidates else min(duration, start + max_len)
    if end - start < min_len:
        for item in ends:
            if end < item <= start + max_len + 0.05:
                end = item
                if end - start >= min_len:
                    break
        if end - start < min_len:
            end = min(duration, start + min_len)
    if end - start > max_len + 0.2:
        end = min(duration, start + max_len)
    if end <= start:
        end = min(duration, start + min_len)
    return round(start, 2), round(min(duration, end), 2)


def _hashtags(value) -> list[str]:
    if isinstance(value, str):
        return [part for part in re.split(r"[\s,，]+", value) if part.strip()]
    if isinstance(value, list):
        return [str(item) for item in value]
    return []


def normalize_hashtag(tag: str) -> str:
    cleaned = re.sub(r"\s+", "", str(tag or "")).strip().lstrip("#")
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]", "", cleaned)
    if not cleaned:
        return ""
    return "#" + cleaned[:18]


def normalize_copy(raw: dict, fallback_text: str) -> dict:
    title = re.sub(r"\s+", " ", str(raw.get("title") or "")).strip()
    pulled = re.findall(r"#([^\s#]{1,18})", title)
    title = re.sub(r"#[^\s#]+", "", title).strip(" -|，,")
    if not title:
        title = re.sub(r"\s+", "", fallback_text)[:22] or "精彩片段"
    title = title[:30]
    tags: list[str] = []
    seen: set[str] = set()
    for tag in [*_hashtags(raw.get("hashtags")), *["#" + item for item in pulled]]:
        norm = normalize_hashtag(tag)
        key = norm.lower()
        if not norm or key in seen:
            continue
        seen.add(key)
        tags.append(norm)
        if len(tags) >= 5:
            break
    if len(tags) < 2:
        for extra in ("#口播", "#干货"):
            if extra.lower() not in seen:
                tags.append(extra)
                seen.add(extra.lower())
            if len(tags) >= 2:
                break
    description = re.sub(r"\s+", " ", str(raw.get("description") or "")).strip()
    if not description:
        description = fallback_text[:120]
    return {"title": title, "hashtags": tags[:5], "description": description[:200]}


def _mostly_cjk(text: str) -> bool:
    cjk = sum(1 for char in text if "\u4e00" <= char <= "\u9fff")
    return cjk >= max(1, len(text) // 3)


def wrap_caption(text: str, limit: int = 14) -> list[str]:
    """一条字幕最多两行；更长的句子拆成多条。"""
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip()
    if _mostly_cjk(cleaned):
        cleaned = cleaned.replace(" ", "")
    if not cleaned:
        return []
    chunk = limit * 2
    parts = [cleaned[index:index + chunk] for index in range(0, len(cleaned), chunk)]
    wrapped = []
    for part in parts:
        lines = [part[index:index + limit] for index in range(0, len(part), limit)]
        wrapped.append("\n".join(lines[:2]))
    return wrapped


def build_captions(segments: list[dict], start: float, end: float) -> list[dict]:
    cues = []
    for segment in segments:
        seg_start = _finite(segment.get("start"))
        seg_end = _finite(segment.get("end"))
        if seg_start is None or seg_end is None or seg_end <= start or seg_start >= end:
            continue
        text = str(segment.get("text") or "").strip()
        pieces = wrap_caption(text)
        if not pieces:
            continue
        left = max(start, seg_start)
        right = min(end, seg_end)
        if right - left < 0.2:
            continue
        span = (right - left) / len(pieces)
        for index, piece in enumerate(pieces):
            cue_start = left + span * index
            cue_end = left + span * (index + 1)
            cue = {
                "start": round(cue_start - start, 2),
                "end": round(max(cue_start - start + 0.2, cue_end - start), 2),
                "text": piece,
                "origin": str(segment.get("origin") or "asr"),
                "confirmed": bool(segment.get("confirmed")),
                "low_confidence": bool(segment.get("low_confidence")),
            }
            if segment.get("review_reason"):
                cue["review_reason"] = str(segment.get("review_reason"))
            cues.append(cue)
    cues.sort(key=lambda item: (item["start"], item["end"]))
    return cues


def _overlap(left: dict, right: dict) -> float:
    return max(0.0, min(left["end"], right["end"]) - max(left["start"], right["start"]))


def _end_basis(segments: list[dict], end: float) -> str:
    """切点若来自声学句尾，记下是停在静音里还是停在下一句之前。"""
    for item in segments:
        seg_end = _finite(item.get("end"))
        basis = str(item.get("end_basis") or "")
        if seg_end is None or basis not in {"quiet", "boundary", "timestamp"}:
            continue
        if abs(seg_end - end) <= 0.03:
            return basis
    return ""


def clean_douyin_clips(
    items: list,
    duration: float,
    segments: list[dict],
    *,
    max_clips: int,
    min_seconds: float | None = None,
    max_seconds: float | None = None,
    strict_max: bool = False,
) -> list[dict]:
    """校验模型选段：截断、吸句、去重叠，并补上字幕和发布文案。"""
    duration = float(duration)
    if not math.isfinite(duration) or duration <= 0:
        return []
    min_len, max_len = effective_bounds(duration, min_seconds, max_seconds, strict_max=strict_max)
    prepared = []
    for item in items:
        if not isinstance(item, dict):
            continue
        start = _finite(item.get("start"))
        end = _finite(item.get("end"))
        if start is None or end is None:
            continue
        start = max(0.0, min(duration, start))
        end = max(0.0, min(duration, end))
        if end - start < 0.8:
            continue
        fitted = fit_clip(start, end, segments, duration, min_len, max_len, strict_max=strict_max)
        if fitted is None:
            continue
        start, end = fitted
        length = end - start
        floor = 3.0 if strict_max else max(5.0, min_len) - 0.35
        ceiling = max_len + (0.0 if strict_max else 0.75)
        if length < floor or length > ceiling:
            continue
        spoken = text_in_range(segments, start, end)
        if len(re.sub(r"\s+", "", spoken)) < 4:
            continue
        try:
            score = int(float(item.get("score") or item.get("importance") or 3))
        except (TypeError, ValueError):
            score = 3
        score = max(1, min(5, score))
        copy = normalize_copy(item, spoken)
        prepared.append({
            "start": start,
            "end": end,
            "score": score,
            "hook": str(item.get("hook") or "")[:80],
            "reason": str(item.get("reason") or "")[:200],
            "end_basis": _end_basis(segments, end) if strict_max else "",
            **copy,
            "captions": build_captions(segments, start, end),
        })
    prepared.sort(key=lambda item: (-item["score"], item["start"], item["end"]))
    chosen: list[dict] = []
    limit = max(1, int(max_clips))
    for item in prepared:
        if any(_overlap(item, other) > 0.35 for other in chosen):
            continue
        chosen.append(item)
        if len(chosen) >= limit:
            break
    chosen.sort(key=lambda item: item["start"])
    for index, item in enumerate(chosen, start=1):
        item["index"] = index
        item["duration"] = round(item["end"] - item["start"], 2)
    return chosen


def skin_subject_box(rgb: bytes, width: int, height: int) -> dict | None:
    """在缩小的 RGB 帧上找肤色块，返回 0–1000 的主体框。找不到就返回 None，调用方居中。"""
    width = int(width)
    height = int(height)
    needed = width * height * 3
    if width < 8 or height < 8 or len(rgb) < needed:
        return None
    limit_y = max(1, int(height * 0.82))
    min_x, min_y = width, limit_y
    max_x, max_y = 0, 0
    count = 0
    for y in range(limit_y):
        row = y * width * 3
        for x in range(width):
            index = row + x * 3
            red, green, blue = rgb[index], rgb[index + 1], rgb[index + 2]
            if red > 95 and green > 40 and blue > 20 and red > green and red > blue and (red - green) > 15 and (red - blue) > 15:
                count += 1
                if x < min_x:
                    min_x = x
                if y < min_y:
                    min_y = y
                if x > max_x:
                    max_x = x
                if y > max_y:
                    max_y = y
    area = width * limit_y
    if count < area * 0.015 or count > area * 0.55 or max_x <= min_x or max_y <= min_y:
        return None
    return {
        "x": round(min_x / width * 1000, 1),
        "y": round(min_y / height * 1000, 1),
        "width": round((max_x - min_x + 1) / width * 1000, 1),
        "height": round((max_y - min_y + 1) / height * 1000, 1),
    }


def speaker_turns(segments: list[dict], start: float, end: float) -> list[dict]:
    turns = []
    current = None
    for segment in segments:
        seg_start = _finite(segment.get("start"))
        seg_end = _finite(segment.get("end"))
        if seg_start is None or seg_end is None or seg_end <= start or seg_start >= end:
            continue
        speaker = str(segment.get("speaker") or "speaker_unknown")
        if current and current["speaker"] == speaker and seg_start - current["end"] < 1.2:
            current["end"] = max(current["end"], min(end, seg_end))
            continue
        current = {
            "speaker": speaker,
            "start": max(start, seg_start),
            "end": min(end, seg_end),
        }
        turns.append(current)
    return turns


def sample_times(start: float, end: float, segments: list[dict]) -> list[float]:
    """多说话人时每个回合取一帧；否则取前、中、后三帧。"""
    turns = speaker_turns(segments, start, end)
    named = [turn for turn in turns if turn["speaker"] != "speaker_unknown"]
    if len({turn["speaker"] for turn in named}) >= 2:
        times = []
        for turn in named:
            times.append(round((turn["start"] + turn["end"]) / 2, 2))
            if len(times) >= 6:
                break
        return times
    span = max(0.1, end - start)
    return [round(start + span * part, 2) for part in (0.2, 0.5, 0.8)]


def _nearest_box(samples: list[dict], moment: float, window: float = 4.0) -> dict | None:
    best = None
    best_dist = window
    for item in samples:
        stamp = _finite(item.get("time"))
        box = item.get("box")
        if stamp is None or not isinstance(box, dict):
            continue
        dist = abs(stamp - moment)
        if dist <= best_dist:
            best = box
            best_dist = dist
    return best


def build_subject_track(
    start: float,
    end: float,
    segments: list[dict],
    boxes: list[dict],
    skin_samples: list[dict],
) -> list[dict]:
    """成片内的主体轨迹。时间从成片 0 秒起算，方便 ffmpeg 的 t。"""
    turns = speaker_turns(segments, start, end)
    named = [turn for turn in turns if turn["speaker"] != "speaker_unknown"]
    anchors: list[tuple[float, dict]] = []
    if len({turn["speaker"] for turn in named}) >= 2:
        for turn in named:
            moment = (turn["start"] + turn["end"]) / 2
            box = _nearest_box(boxes, moment) or _nearest_box(skin_samples, moment)
            if box:
                anchors.append((moment, box))
    if not anchors:
        pool = boxes or skin_samples
        for item in pool:
            stamp = _finite(item.get("time"))
            box = item.get("box")
            if stamp is None or not isinstance(box, dict) or stamp < start - 1 or stamp > end + 1:
                continue
            anchors.append((stamp, box))
            if len(anchors) >= 6:
                break
    track = []
    seen: set[float] = set()
    for moment, box in anchors:
        relative = round(max(0.0, moment - start), 2)
        if relative in seen:
            continue
        seen.add(relative)
        track.append({"timestamp": relative, "subject_box": box})
    track.sort(key=lambda item: item["timestamp"])
    return track


def _line(segment: dict) -> str:
    speaker = str(segment.get("speaker") or "")
    if speaker and speaker != "speaker_unknown":
        return f"[{float(segment['start']):.1f}-{float(segment['end']):.1f} {speaker}] {segment.get('text') or ''}"
    return _format_segment(segment)


def douyin_prompt(
    duration: float,
    minimum: float,
    maximum: float,
    count: int,
    transcript: str,
    instruction: str,
    range_start: float,
    range_end: float,
    *,
    keep_ratio: bool = False,
) -> str:
    extra = f"\n额外要求（优先）：{instruction.strip()}\n" if instruction.strip() else ""
    if keep_ratio:
        opening = (
            "你是短视频剪辑。下面是一条原片的语音转写，总时长 "
            f"{duration:.1f} 秒。请从中挑选最多 {count} 条可以单独发布的短视频。"
            "成片保持原视频比例，不要改成竖屏。\n"
        )
    else:
        opening = (
            "你是抖音短视频剪辑。下面是一条原片的语音转写，总时长 "
            f"{duration:.1f} 秒。请从中挑选最多 {count} 条可以单独发布的竖屏短视频（9:16）。\n"
        )
    return (
        opening
        + f"每条时长 {minimum:.0f}–{maximum:.0f} 秒，时间必须落在 {range_start:.1f}–{range_end:.1f} 内。"
        "范围外的句子只供理解，不能拿来做选段。\n\n"
        "要求：\n"
        "- 每条单独能看懂：开头有钩子，中间有信息，结尾有收束，不要半句话\n"
        "- 优先金句、冲突、反转、具体故事和可转发的观点；跳过寒暄、广告、重复和长时间沉默\n"
        "- 条目之间不要重叠，起止尽量落在句子边界\n"
        "- 素材不够就少选，不要为了凑数硬切，也不要编造时间\n"
        "- 标题 30 字以内，3 到 5 个带 # 的话题，一句简介\n"
        '- 只输出 JSON 数组：[{"start":12.0,"end":46.0,"title":"标题","hashtags":["#话题"],'
        '"description":"简介","hook":"开头为什么能留人","score":5}]\n'
        "- 没有合适片段就输出 []\n"
        f"{extra}\n字幕：\n{transcript}"
    )


def _in_core(item: dict, start: float, end: float) -> bool:
    left = _finite(item.get("start")) if isinstance(item, dict) else None
    right = _finite(item.get("end")) if isinstance(item, dict) else None
    if left is None or right is None:
        return False
    mid = (left + right) / 2
    return start - 0.5 <= mid <= end + 0.5


def fallback_highlights(
    segments: list[dict],
    duration: float,
    count: int,
    *,
    min_seconds: float | None = None,
    max_seconds: float | None = None,
    strict_max: bool = False,
) -> list[dict]:
    """模型没有给出可用选段时，按口播密度铺一组不重叠的窗口。"""
    min_len, max_len = effective_bounds(duration, min_seconds, max_seconds, strict_max=strict_max)
    if not segments or duration < 5:
        return []
    if strict_max:
        drafts = []
        for segment in segments:
            start = _finite(segment.get("start"))
            if start is None:
                continue
            end = sentence_end_within(start, segments, max_len, minimum=min(3.0, max_len))
            if end is None:
                continue
            spoken = text_in_range(segments, start, end)
            chars = len(re.sub(r"\s+", "", spoken))
            if chars < 4:
                continue
            density = chars / max(1.0, end - start)
            drafts.append({
                "start": start,
                "end": end,
                "title": re.sub(r"\s+", "", spoken)[:22],
                "description": spoken[:120],
                "hashtags": [],
                "score": max(1, min(5, int(round(density * 2)))),
                "hook": "",
                "reason": "按句尾收在时长内",
            })
        if not drafts and duration <= max_len + 0.05:
            spoken = text_in_range(segments, 0, duration)
            if len(re.sub(r"\s+", "", spoken)) >= 4:
                drafts.append({
                    "start": 0.0,
                    "end": duration,
                    "title": re.sub(r"\s+", "", spoken)[:22],
                    "description": spoken[:120],
                    "hashtags": [],
                    "score": 3,
                    "hook": "",
                    "reason": "原片本身不超过时长",
                })
        return clean_douyin_clips(
            drafts, duration, segments,
            max_clips=count, min_seconds=min_len, max_seconds=max_len, strict_max=True,
        )
    target = min(max_len, max(min_len, 36.0))
    step = max(10.0, target * 0.62)
    drafts = []
    cursor = 0.0
    while cursor < duration - 4:
        end = min(duration, cursor + target)
        spoken = text_in_range(segments, cursor, end)
        chars = len(re.sub(r"\s+", "", spoken))
        if chars >= 8 and end - cursor >= min(min_len, duration) * 0.8:
            density = chars / max(1.0, end - cursor)
            bonus = 1 if ("？" in spoken or "?" in spoken or "！" in spoken) else 0
            drafts.append({
                "start": cursor,
                "end": end,
                "title": re.sub(r"\s+", "", spoken)[:22],
                "description": spoken[:120],
                "hashtags": [],
                "score": max(1, min(5, int(round(density * 2)) + bonus)),
                "hook": "",
                "reason": "按口播密度挑选",
            })
        cursor += step
        if end >= duration:
            break
    if not drafts:
        spoken = text_in_range(segments, 0, duration)
        if len(re.sub(r"\s+", "", spoken)) >= 4:
            drafts.append({
                "start": float(segments[0].get("start") or 0),
                "end": min(duration, max(float(segments[-1].get("end") or duration), min_len)),
                "title": re.sub(r"\s+", "", spoken)[:22],
                "description": spoken[:120],
                "hashtags": [],
                "score": 3,
                "hook": "",
                "reason": "整段口播",
            })
    return clean_douyin_clips(
        drafts,
        duration,
        segments,
        max_clips=count,
        min_seconds=min_len,
        max_seconds=max_len,
    )


def plan_douyin_shorts(
    segments: list[dict],
    duration: float,
    *,
    instruction: str = "",
    max_clips: int = 0,
    min_seconds: float | None = None,
    max_seconds: float | None = None,
    request_ai=None,
    log=print,
    keep_ratio: bool = False,
) -> dict:
    """让模型按块挑选抖音高光。接口失败要抛出去；返回空数组时才用口播密度兜底。"""
    duration = float(duration)
    if not math.isfinite(duration) or duration < 5:
        raise AIResponseError("原片短于 5 秒，不够做成一条抖音短视频")
    if not segments:
        raise AIResponseError("没有识别到口播，无法挑选抖音高光")
    asked_max, asked_count = requested_limits(instruction)
    if asked_max is not None and max_seconds is not None:
        asked_max = min(float(asked_max), float(max_seconds))
    elif max_seconds is not None:
        asked_max = float(max_seconds)
    if asked_max is not None and (asked_max < 5 or asked_max > 90):
        raise AIResponseError(f"要求的单条时长 {asked_max:g} 秒超出可执行范围（5–90 秒），没有生成成片。")
    strict_max = asked_max is not None
    if asked_count:
        max_clips = asked_count if max_clips <= 0 else min(int(max_clips), asked_count)
    minimum, maximum = effective_bounds(
        duration, min_seconds, asked_max, strict_max=strict_max,
    )
    budget = clip_budget(duration, max_clips or None)
    ask = request_ai or _request_ai
    chunks = chunk_segments(segments, char_budget=4500, context_chars=180) or [{
        "segments": segments,
        "start": float(segments[0]["start"]),
        "end": float(segments[-1]["end"]),
    }]
    raw: list[dict] = []
    service_errors: list[Exception] = []
    response_errors: list[Exception] = []
    for index, chunk in enumerate(chunks, start=1):
        core_start = float(chunk["start"])
        core_end = float(chunk["end"])
        transcript = "\n".join(_line(segment) for segment in chunk["segments"])
        # 每块只求这一段素材能支撑的条数，最后再按分数全局截断。
        local_count = max(1, min(budget, 4))
        prompt = douyin_prompt(
            duration, minimum, maximum, local_count, transcript,
            instruction, core_start, core_end, keep_ratio=keep_ratio,
        )
        log(f"挑选抖音片段 {index}/{len(chunks)}：{core_start:.1f}s-{core_end:.1f}s")
        try:
            items = ask(prompt, log)
        except AIServiceError as exc:
            # 没配 Key 时用口播密度继续出片。401 / 超时仍算失败，避免把坏密钥藏起来。
            if "没有配置" in str(exc):
                response_errors.append(exc)
                log(f"未配置文本模型，改用口播密度：{exc}")
            else:
                service_errors.append(exc)
                log(f"模型调用失败：{exc}")
            continue
        except AIResponseError as exc:
            response_errors.append(exc)
            log(f"模型没有返回可用 JSON：{exc}")
            continue
        raw.extend(item for item in items if _in_core(item, core_start, core_end))
    if service_errors and not raw and not response_errors:
        raise service_errors[0]
    cleaned = clean_douyin_clips(
        raw, duration, segments,
        max_clips=budget, min_seconds=minimum, max_seconds=maximum, strict_max=strict_max,
    )
    source = "llm"
    warnings: list[str] = []
    if service_errors and cleaned:
        warnings.append(f"有 {len(service_errors)} 段模型调用失败，已保留成功的选段。")
    if not cleaned:
        cleaned = fallback_highlights(
            segments, duration, budget,
            min_seconds=minimum, max_seconds=maximum, strict_max=strict_max,
        )
        source = "heuristic"
        if response_errors or not raw:
            warnings.append("模型没有给出可用选段，已按口播密度挑选。")
        else:
            warnings.append("模型选段都落在句子外面或互相重叠，已按口播密度重选。")
    if not cleaned:
        if strict_max:
            raise AIResponseError(
                f"无法在 {maximum:g} 秒内选出完整口播。没有把整段原片当成成片，也没有在句中截断。"
            )
        raise AIResponseError("没有找到适合抖音的口播片段")
    return {
        "source": source,
        "budget": budget,
        "min_seconds": round(minimum, 1),
        "max_seconds": round(maximum, 1),
        "limit_mode": "cap" if strict_max else "window",
        "warnings": warnings,
        "clips": cleaned,
    }


def boxes_from_understanding(data: dict | None) -> list[dict]:
    """理解结果里的 subject_box 转成 {time, box}。没有就返回空列表。"""
    if not isinstance(data, dict):
        return []
    visual = ((data.get("tracks") or {}).get("visual") or [])
    boxes = []
    for item in visual:
        if not isinstance(item, dict):
            continue
        box = item.get("subject_box") or item.get("box")
        if not isinstance(box, dict):
            continue
        stamp = _finite(item.get("timestamp", item.get("time")))
        if stamp is None:
            continue
        boxes.append({"time": stamp, "box": box})
    return boxes


def ass_timestamp(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    rest = seconds % 60
    return f"{hours}:{minutes:02d}:{rest:05.2f}"


def ass_text(text: str) -> str:
    cleaned = str(text or "").replace("\\", "").replace("{", "｛").replace("}", "｝")
    return cleaned.replace("\n", "\\N")


def build_ass(cues: list[dict], width: int, height: int, font_name: str) -> str:
    """底部白字黑边，安全区大概在画面下方 16%。"""
    font_size = max(18, int(height * 0.034))
    margin_v = max(24, int(height * 0.16))
    events = []
    for cue in cues:
        text = ass_text(cue.get("text") or "")
        if not text:
            continue
        events.append(
            f"Dialogue: 0,{ass_timestamp(float(cue['start']))},{ass_timestamp(float(cue['end']))},"
            f"Caption,,0,0,0,,{text}"
        )
    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {int(width)}\n"
        f"PlayResY: {int(height)}\n"
        "WrapStyle: 2\n"
        "ScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Caption,{font_name},{font_size},&H00FFFFFF,&H000000FF,&H00000000,&H64000000,"
        f"-1,0,0,0,100,100,0,0,1,4,0,2,70,70,{margin_v},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    return header + "\n".join(events) + ("\n" if events else "")
