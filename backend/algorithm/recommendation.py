import json
from pathlib import Path

from algorithm.type_chart import get_multiplier


OFFENSE_POINTS = {4: 2, 2: 1, 1: 0, 0.5: -1, 0.25: -1, 0: -1}

DEFENSE_POINTS = {4: -2, 2: -1, 1: 0, 0.5: 1, 0.25: 1, 0: 2}

BASE_SCORE = 50
SCORE_PER_POINT = 12.5

RATINGS = [
    (70, "good", "좋음"),
    (40, "normal", "보통"),
    (0, "bad", "나쁨"),
]

STAT_WEIGHT = 0.3

FIXED_IV = 15
FIXED_EV = 0

STAT_RATIO_RANGE = 0.5


_BASE_STATS_BY_ID: dict[int, list[int]] | None = None


def _base_stats_by_id() -> dict[int, list[int]]:
    global _BASE_STATS_BY_ID
    if _BASE_STATS_BY_ID is None:
        path = Path(__file__).resolve().parents[2] / "data" / "mon.json"
        rows = json.loads(path.read_text(encoding="utf-8"))
        _BASE_STATS_BY_ID = {row["id"]: row["base_stats"] for row in rows if row.get("base_stats")}
    return _BASE_STATS_BY_ID


def calc_stats(base_stats: list[int], level: int) -> list[int]:
    if len(base_stats) != 6:
        raise ValueError("종족값은 6개여야 합니다.")
    if not 1 <= level <= 100:
        raise ValueError("레벨은 1~100이어야 합니다.")
    stats = []
    for index, base in enumerate(base_stats):
        value = (2 * base + FIXED_IV + FIXED_EV // 4) * level // 100
        stats.append(value + level + 10 if index == 0 else value + 5)
    return stats


def _opponent_base_stats(opponent: dict) -> list[int] | None:
    if opponent.get("base_stats"):
        return opponent["base_stats"]
    pokemon_id = opponent.get("pokemon_id")
    return _base_stats_by_id().get(pokemon_id) if pokemon_id is not None else None


def _stat_comparison(my_base_stats: list[int], opponent_party: list[dict], my_level: int | None) -> dict | None:
    opponent_stats = [_opponent_base_stats(opponent) for opponent in opponent_party]
    levels = [opponent.get("level") for opponent in opponent_party]
    if any(stats is None for stats in opponent_stats) or any(level is None for level in levels):
        return None

    level = my_level if my_level is not None else max(levels)
    my_total = sum(calc_stats(my_base_stats, level))
    opponent_totals = [sum(calc_stats(stats, lv)) for stats, lv in zip(opponent_stats, levels)]
    opponent_average = sum(opponent_totals) / len(opponent_totals)
    ratio = my_total / opponent_average
    stat_score = BASE_SCORE + 50 * max(-1, min(1, (ratio - 1) / STAT_RATIO_RANGE))
    return {
        "level": level,
        "my_stat_total": my_total,
        "opponent_average_stat_total": round(opponent_average, 1),
        "ratio": round(ratio, 2),
        "stat_score": round(stat_score, 1),
    }


def _best_offense(my_types: list[str], opponent_types: list[str]) -> tuple[float, str]:
    return max((get_multiplier(attack_type, opponent_types), attack_type) for attack_type in my_types)


def _worst_defense(my_types: list[str], opponent_types: list[str]) -> tuple[float, str]:
    return max((get_multiplier(attack_type, my_types), attack_type) for attack_type in opponent_types)


def _to_type_score(average_points: float) -> float:
    return min(100, max(0, BASE_SCORE + average_points * SCORE_PER_POINT))


def _to_score(average_points: float) -> int:
    return round(_to_type_score(average_points))


def _to_rating(score: int) -> tuple[str, str]:
    for minimum, rating, label in RATINGS:
        if score >= minimum:
            return rating, label
    return RATINGS[-1][1], RATINGS[-1][2]


def evaluate_against_party(
    my_types: list[str],
    opponent_party: list[dict],
    my_base_stats: list[int] | None = None,
    my_level: int | None = None,
) -> dict:
    if not opponent_party:
        raise ValueError("상대 파티가 비어 있습니다.")

    details = []
    for opponent in opponent_party:
        offense, attack_type = _best_offense(my_types, opponent["types"])
        defense, threat_type = _worst_defense(my_types, opponent["types"])
        points = OFFENSE_POINTS[offense] + DEFENSE_POINTS[defense]
        details.append({
            "pokemon_id": opponent.get("pokemon_id"),
            "name": opponent.get("name"),
            "level": opponent.get("level"),
            "types": list(opponent["types"]),
            "offense_multiplier": offense,
            "best_attack_type": attack_type,
            "defense_multiplier": defense,
            "threat_type": threat_type,
            "points": points,
        })

    average_points = sum(detail["points"] for detail in details) / len(details)
    type_score = _to_type_score(average_points)
    stat = _stat_comparison(my_base_stats, opponent_party, my_level) if my_base_stats else None
    if stat is None:
        score = round(type_score)
    else:
        score = round(type_score * (1 - STAT_WEIGHT) + stat["stat_score"] * STAT_WEIGHT)
    rating, rating_label = _to_rating(score)

    return {
        "score": score,
        "rating": rating,
        "rating_label": rating_label,
        "summary": {
            "opponent_count": len(details),
            "advantage_count": sum(d["offense_multiplier"] > 1 for d in details),
            "disadvantage_count": sum(d["offense_multiplier"] < 1 for d in details),
            "weak_to_count": sum(d["defense_multiplier"] > 1 for d in details),
            "resist_count": sum(d["defense_multiplier"] < 1 for d in details),
            "average_points": round(average_points, 2),
            "type_score": round(type_score, 1),
            "stat": stat,
        },
        "details": details,
    }


def rank_candidates(candidates: list[dict], opponent_party: list[dict]) -> list[dict]:
    ranked = []
    for candidate in candidates:
        result = evaluate_against_party(candidate["types"], opponent_party, candidate.get("base_stats"))
        ranked.append({"id": candidate.get("id"), "name": candidate.get("name"), **result})
    return sorted(ranked, key=lambda item: (-item["score"], item["id"] is None, item["id"] or 0))
