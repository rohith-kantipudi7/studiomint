"""Trace wall centre-lines in a raster floor plan.

Walls in architectural drawings are long, thick, dark bands; dimension lines, text and hatching are
thin or short. We keep long dark runs of wall-like thickness, close small gaps where doors sit and
report those gaps as likely doorways. Output coordinates are in the original image's pixels.
"""
from __future__ import annotations

import io

import numpy as np
from PIL import Image, UnidentifiedImageError

Image.MAX_IMAGE_PIXELS = 60_000_000
FORMATS = {'PNG', 'JPEG', 'WEBP'}
WORK_SIDE = 1600


class PlanError(ValueError):
    pass


def _otsu(gray: np.ndarray) -> int:
    hist = np.bincount(gray.ravel(), minlength=256).astype(np.float64)
    total = gray.size
    weights = np.cumsum(hist)
    means = np.cumsum(hist * np.arange(256))
    with np.errstate(divide='ignore', invalid='ignore'):
        between = (means[-1] * weights - means * total) ** 2 / (weights * (total - weights))
    between = np.nan_to_num(between, nan=-1)
    # Clean two-tone drawings give a flat optimum; take its middle.
    best = np.flatnonzero(between >= between.max() - 1e-9)
    return int(best.mean())


def _runs(row: np.ndarray, min_length: int):
    padded = np.concatenate(([False], row, [False]))
    edges = np.flatnonzero(padded[1:] != padded[:-1])
    starts, ends = edges[::2], edges[1::2]
    keep = ends - starts >= min_length
    return starts[keep], ends[keep]


def _bands(mask: np.ndarray, min_length: int, min_thick: int, max_thick: int):
    """Horizontal bands of long runs stacked over consecutive rows: (x0, x1, y_centre, thickness)."""
    active, done = [], []
    for y in range(mask.shape[0]):
        starts, ends = _runs(mask[y], min_length)
        used = set()
        next_active = []
        for band in active:
            match = None
            for i, (s, e) in enumerate(zip(starts, ends)):
                if i in used:
                    continue
                overlap = min(e, band['x1']) - max(s, band['x0'])
                if overlap > .6 * min(e - s, band['x1'] - band['x0']):
                    match = i
                    break
            if match is None:
                done.append(band)
                continue
            used.add(match)
            band['xs0'].append(starts[match]); band['xs1'].append(ends[match]); band['y1'] = y
            band['x0'], band['x1'] = starts[match], ends[match]
            next_active.append(band)
        for i, (s, e) in enumerate(zip(starts, ends)):
            if i not in used:
                next_active.append({'x0': s, 'x1': e, 'xs0': [s], 'xs1': [e], 'y0': y, 'y1': y})
        active = next_active
    done.extend(active)
    result = []
    for band in done:
        thickness = band['y1'] - band['y0'] + 1
        if min_thick <= thickness <= max_thick:
            result.append([float(np.median(band['xs0'])), float(np.median(band['xs1'])), (band['y0'] + band['y1'] + 1) / 2, thickness])
    return result


def _merge(bands, gap_limit: float, door_min: float):
    """Join collinear pieces; gaps of door size become doorways."""
    bands = sorted(bands, key=lambda b: (round(b[2] / max(b[3], 1)), b[0]))
    merged, doors = [], []
    for band in bands:
        if merged:
            last = merged[-1]
            same_line = abs(last[2] - band[2]) <= max(last[3], band[3]) * .75
            gap = band[0] - last[1]
            if same_line and gap <= gap_limit:
                if gap >= door_min:
                    doors.append([(last[1] + band[0]) / 2, (last[2] + band[2]) / 2, gap])
                last[1] = max(last[1], band[1]); last[3] = max(last[3], band[3])
                continue
        merged.append(list(band))
    return merged, doors


def detect_walls(data: bytes) -> dict:
    try:
        image = Image.open(io.BytesIO(data))
        if image.format not in FORMATS:
            raise PlanError('Use a PNG, JPG or WebP plan image.')
        image.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise PlanError('This plan image could not be read.') from error
    width, height = image.size
    scale = min(1.0, WORK_SIDE / max(width, height))
    gray = image.convert('L')
    if scale < 1:
        gray = gray.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.Resampling.LANCZOS)
    pixels = np.asarray(gray, dtype=np.uint8)
    dark = pixels <= min(_otsu(pixels), 170)
    side = max(pixels.shape)
    min_length, min_thick, max_thick = max(18, int(side * .035)), max(3, int(side * .0035)), max(6, int(side * .03))

    horizontal = _bands(dark, min_length, min_thick, max_thick)
    vertical = [[b[0], b[1], b[2], b[3]] for b in _bands(dark.T, min_length, min_thick, max_thick)]
    gap_limit, door_min = side * .09, side * .025
    horizontal, doors_h = _merge(horizontal, gap_limit, door_min)
    vertical, doors_v = _merge(vertical, gap_limit, door_min)

    segments = [[b[0], b[2], b[1], b[2], b[3]] for b in horizontal] + [[b[2], b[0], b[2], b[1], b[3]] for b in vertical]
    # Run each wall's ends on to the centre-line of a perpendicular wall it nearly meets.
    for seg in segments:
        is_h = seg[1] == seg[3]
        for other in segments:
            if (other[1] == other[3]) == is_h:
                continue
            reach = max(seg[4], other[4]) * 1.6
            if is_h:
                x, y0, y1 = other[0], min(other[1], other[3]), max(other[1], other[3])
                if y0 - reach <= seg[1] <= y1 + reach:
                    if abs(seg[0] - x) <= reach:
                        seg[0] = x
                    if abs(seg[2] - x) <= reach:
                        seg[2] = x
            else:
                y, x0, x1 = other[1], min(other[0], other[2]), max(other[0], other[2])
                if x0 - reach <= seg[0] <= x1 + reach:
                    if abs(seg[1] - y) <= reach:
                        seg[1] = y
                    if abs(seg[3] - y) <= reach:
                        seg[3] = y
    inverse = 1 / scale
    segments = [[round(v * inverse, 1) for v in seg] for seg in segments if max(abs(seg[2] - seg[0]), abs(seg[3] - seg[1])) >= min_length]
    doors = [[round(x * inverse, 1), round(y * inverse, 1), round(g * inverse, 1), 'h'] for x, y, g in doors_h]
    doors += [[round(y * inverse, 1), round(x * inverse, 1), round(g * inverse, 1), 'v'] for x, y, g in doors_v]
    return {'width': width, 'height': height, 'segments': segments[:600], 'doors': doors[:120]}
