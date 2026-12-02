"""스토리 장소별 "실제로 잡을 수 있게 되는 시점" 표 만들기 → src/data/story/encounter-stages.json

왜 필요한가
- 서버 출현 데이터(GET /api/locations/{id}/pokemon)에는 잡는 방법(풀숲·파도타기·낚시·선물)과 레벨이 없습니다.
- 그래서 1번도로처럼 처음 지나가는 장소에 "파도타기로 가는 깊은 풀숲(Lv.32~35)"의 곤율랭이 섞이면
  1번째 관장 전에 잡을 수 있는 포켓몬으로 잘못 계산됐습니다.
- 이 스크립트는 PokeAPI의 블랙/화이트(BW1) 출현 방식·레벨로, 서버 데이터의 각 (장소, 포켓몬)이
  스토리 몇 단계부터 실제로 잡히는지 계산해서, 장소의 단계보다 늦어지는 것만 적습니다.

규칙 (단계 = 0: 1번째 관장 전 … 8: 사천왕·챔피언 전, 9: 엔딩 뒤)
- 풀숲·흔들리는 풀숲·동굴 먼지·다리 그림자: 최저 레벨이 그 장소 단계의 추천 레벨 + 5 이하이면 그 장소 단계.
  그보다 높으면(초반 장소의 고레벨 구역 = 파도타기로 가는 구역) 파도타기 단계 이후, 레벨이 맞는 단계부터.
- 파도타기(물결 포함)로만 나오면 파도타기를 받는 단계(6)부터.
- 낚시로만 나오면 엔딩 뒤(9). 블랙/화이트의 낚싯대(좋은낚싯대)는 게치스를 이긴 뒤 받습니다.
- 누구나 받는 알 선물(18번도로 활화르바 알)은 그 장소 단계.
- 고르는 선물(꿈터 원숭이)·교환·고정 심볼로만 나오거나 BW1에는 그 장소에 없으면 그 장소에서는 잡을 수 없음(99).
  (꿈터 원숭이처럼 스타팅에 따라 정해지는 선물은 화면 쪽 config/storyProgress.ts에서 따로 처리합니다)

실행: 백엔드를 켠 뒤  python frontend/scripts/build_encounter_stages.py  (API 주소: 환경 변수 API, 기본 http://127.0.0.1:8000/api)
PokeAPI 응답은 OS 임시 폴더(psg-pokeapi-cache)에 저장해서 다시 실행할 때는 요청하지 않습니다.
"""
import json
import os
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

API = os.environ.get("API", "http://127.0.0.1:8000/api").rstrip("/")
OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "story" / "encounter-stages.json"
CACHE = Path(tempfile.gettempdir()) / "psg-pokeapi-cache"
CACHE.mkdir(exist_ok=True)
FIRST_NATIONAL = 494  # 앱 포켓몬 id = 전국도감 번호 - 494

# config/storyProgress.ts의 STORY_STAGES·STAGE_TRAINERS·SURF_STAGE와 같은 값 (테스트에서 같은지 확인합니다)
STAGES = [[54, 1, 55, 2, 46, 26], [3, 27, 47], [28, 48], [4, 29, 30, 49], [5, 24, 50, 32], [6, 33, 51],
          [7, 35, 36, 52, 34, 17, 18, 43], [37, 8, 38, 9, 53], [10, 39, 59]]
STAGE_TRAINERS = ["cress", "lenora", "burgh", "elesa", "clay", "skyla", "brycen", "drayden", "shauntal"]
SURF_STAGE = 6
POSTGAME = len(STAGES)
NOT_HERE = 99
LEVEL_MARGIN = 5

# 서버 장소 id → PokeAPI 장소 이름
SLUGS = {0: ["liberty-garden"], 17: ["unova-route-17"], 24: ["driftveil-drawbridge"], 25: ["village-bridge"], 26: ["dreamyard"],
         27: ["wellspring-cave"], 28: ["pinwheel-forest"], 29: ["desert-resort"], 30: ["relic-castle"], 31: ["lostlorn-forest"],
         32: ["cold-storage"], 33: ["chargestone-cave"], 34: ["mistralton-cave", "guidance-chamber"], 35: ["celestial-tower"],
         36: ["twist-mountain"], 37: ["dragonspiral-tower"], 38: ["moor-of-icirrus"], 39: ["unova-victory-road", "trial-chamber"],
         40: ["giant-chasm"], 41: ["undella-bay"], 42: ["abundant-shrine"], 43: ["p2-laboratory"], 46: ["striaton-city"],
         47: ["nacrene-city"], 48: ["castelia-city"], 49: ["nimbasa-city"], 50: ["driftveil-city"], 51: ["mistralton-city"],
         52: ["icirrus-city"], 53: ["opelucid-city"], 54: ["nuvema-town"], 55: ["accumula-town"], 56: ["lacunosa-town"],
         57: ["undella-town"], 58: ["black-city"], 59: ["unova-pokemon-league"]}
for n in range(1, 24):
    SLUGS.setdefault(n, [f"unova-route-{n}"])

LAND = {"walk", "dark-grass", "grass-spots", "cave-spots", "bridge-spots", "rough-terrain"}
SURF = {"surf", "surf-spots"}
ROD = {"old-rod", "good-rod", "super-rod", "super-rod-spots"}
HOW = {"walk": "풀숲", "dark-grass": "깊은 풀숲", "grass-spots": "흔들리는 풀숲", "cave-spots": "동굴 먼지", "bridge-spots": "다리 그림자",
       "rough-terrain": "거친 땅", "surf": "파도타기", "surf-spots": "파도타기(물결)", "super-rod": "낚시", "super-rod-spots": "낚시(물결)"}


def get_json(url: str, cache: bool):
    key = CACHE / (url.replace("https://", "").replace("/", "_") + ".json") if cache else None
    if key and key.exists():
        return json.loads(key.read_text(encoding="utf-8"))
    req = urllib.request.Request(url, headers={"User-Agent": "pokemon-story-guide-build"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.loads(r.read().decode("utf-8"))
            if key:
                key.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
                time.sleep(0.15)  # PokeAPI 이용 정책(fair use)
            return data
        except Exception as err:  # 잠깐 기다렸다 다시
            last = err
            time.sleep(1.5 * (attempt + 1))
    raise last


def pokeapi(path: str):
    url = path if path.startswith("http") else f"https://pokeapi.co/api/v2/{path.strip('/')}/"
    return get_json(url, cache=True)


def server(path: str):
    return get_json(f"{API}{path}", cache=False)


def bw1_encounters(slugs):
    """PokeAPI에서 그 장소의 BW1 출현: 앱 id → [(방법, 최저 레벨, 최고 레벨)]"""
    region = pokeapi("region/unova")
    loc_url = {l["name"]: l["url"] for l in region["locations"]}
    out = {}
    for slug in slugs:
        if slug not in loc_url:
            continue
        for area in pokeapi(loc_url[slug])["areas"]:
            for pe in pokeapi(area["url"])["pokemon_encounters"]:
                nat = int(pe["pokemon"]["url"].rstrip("/").split("/")[-1])
                for vd in pe["version_details"]:
                    if vd["version"]["name"] not in ("black", "white"):
                        continue
                    for ed in vd["encounter_details"]:
                        out.setdefault(nat - FIRST_NATIONAL, []).append((ed["method"]["name"], ed["min_level"], ed["max_level"]))
    return out


def main():
    stage_level = []
    for tid in STAGE_TRAINERS:
        party = server(f"/trainers/{tid}")["party"]
        stage_level.append(max(p["level"] for p in party) + 3)
    names = {p["id"]: p["name"] for p in server("/pokemon")}

    late, notes = {}, {}
    for stage, place_ids in enumerate(STAGES):
        for place in place_ids:
            listed = [p["id"] for p in server(f"/locations/{place}/pokemon")]
            enc = bw1_encounters(SLUGS[place])
            for pid in listed:
                rows = enc.get(pid, [])
                land = [r for r in rows if r[0] in LAND]
                surf = [r for r in rows if r[0] in SURF]
                rod = [r for r in rows if r[0] in ROD]
                if any(r[0] == "gift-egg" for r in rows):
                    continue  # 누구나 받는 알 선물(18번도로의 활화르바 알)은 그 장소 단계에 받음
                if land:
                    low = min(r[1] for r in land)
                    if low <= stage_level[stage] + LEVEL_MARGIN:
                        continue  # 그 장소 단계에 그대로 잡힘
                    first = next((s for s in range(max(stage, SURF_STAGE), POSTGAME) if stage_level[s] + LEVEL_MARGIN >= low), POSTGAME)
                    kinds = sorted({HOW.get(r[0], r[0]) for r in land if r[1] == low or r[1] >= low})
                    how = f"{'·'.join(kinds)} Lv.{low}~{max(r[2] for r in land)} (파도타기로 가는 구역)"
                elif surf:
                    first = max(stage, SURF_STAGE)
                    how = f"파도타기 Lv.{min(r[1] for r in surf)}~{max(r[2] for r in surf)}"
                elif rod:
                    first = POSTGAME
                    how = "낚시 (낚싯대는 엔딩 뒤)"
                else:
                    first = NOT_HERE
                    methods = sorted({r[0] for r in rows})
                    how = "선물·교환으로만 받음" if methods else "블랙/화이트에서는 이 장소에 나오지 않음"
                late.setdefault(str(place), {})[str(pid)] = first
                notes.setdefault(str(place), {})[str(pid)] = f"{names.get(pid, pid)}: {how}"

    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "_about": "스토리 장소에서 장소 단계보다 늦게 잡히는 포켓몬 (frontend/scripts/build_encounter_stages.py로 생성, 출처: PokeAPI 블랙/화이트 출현 데이터). "
                  "late[장소 id][포켓몬 id] = 그 장소에서 실제로 잡을 수 있게 되는 단계 (9 = 엔딩 뒤, 99 = 그 장소에서는 못 잡음)",
        "stages": STAGES,
        "stage_trainers": STAGE_TRAINERS,
        "stage_level": stage_level,
        "late": late,
        "notes": notes,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    count = sum(len(v) for v in late.values())
    print(f"단계별 추천 레벨 {stage_level}, 늦춰진 (장소, 포켓몬) {count}개 → {OUT}")


if __name__ == "__main__":
    sys.exit(main())
