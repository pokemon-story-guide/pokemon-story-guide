"""관장 시점별 세이브 묵데이터 만들기 + 서버 데이터로 검증.

실행 (frontend 폴더에서): python scripts/build_mock_saves.py [API 주소] [출력 파일]
  기본: http://127.0.0.1:8000 → src/data/saves/mock-saves.json

기준(블랙·화이트 평균 진행):
- 시작 포켓몬 뚜꾸리(가장 많이 고르는 편). 뚜꾸리를 고르면 성신시티 체육관에서 콘(물)과 싸우고, 꿈터에서 콘에게 유리한 야나프(풀)를 받음
  (근거: Bulbapedia·공략 사이트 — 시작 포켓몬에 따라 상대 관장과 선물 원숭이가 정해짐)
- 각 관장 앞 레벨: 에이스 레벨 근처(주력은 에이스 +1~3, 나머지는 조금 낮게). PokémonDB 관장 레벨 + 공략 커뮤니티 권장 레벨 참고
- 파티: 6번째 관장 전까지 4마리, 6번째 관장부터 6마리
검증: 각 포켓몬이 그 시점까지 갈 수 있는 장소(스토리 단계)에서 잡히거나, 잡히는 진화 전 포켓몬을 그 레벨에서 진화시킬 수 있어야 함
      (장소보다 늦게 잡히는 포켓몬은 src/data/story/encounter-stages.json의 단계를 씀 — 화면의 스토리 판단과 같은 기준)
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
API = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
OUT = sys.argv[2] if len(sys.argv) > 2 else "src/data/saves/mock-saves.json"


def get(p):
    with urllib.request.urlopen(API + p, timeout=30) as r:
        return json.loads(r.read())


# 스토리 단계: 단계 k = (k+1)번째 관장 전까지 새로 갈 수 있는 장소
# (0: 마름꽃마을 → 1번도로 → 넝쿨마을(N 첫 배틀) → 2번도로 → 성신시티 → 꿈터)
STAGES = [[54, 1, 55, 2, 46, 26], [3, 27, 47], [28, 48], [4, 29, 30, 49], [5, 24, 50, 32], [6, 33, 51], [7, 35, 36, 52, 34, 17, 18, 43], [37, 8, 38, 9, 53], [10, 39, 59]]
STARTERS = {4}  # 고른 시작 포켓몬 (뚜꾸리)
GIFT = {17: 0}  # 꿈터에서 받는 야나프 (단계 0)
LATE = json.loads((Path(__file__).resolve().parent.parent / "src/data/story/encounter-stages.json").read_text(encoding="utf-8"))["late"]

# 세이브: id, 단계, 장소, 배지 수, 플레이 시간(분), 파티 [(이름, 레벨)]
SAVES = [
    ("n-1", 0, 55, 0, 25, [("뚜꾸리", 7), ("요테리", 5), ("보르쥐", 5), ("다부니", 6)], [54, 1, 55]),
    ("gym-1", 0, 46, 0, 95, [("뚜꾸리", 15), ("야나프", 13), ("요테리", 12), ("보르쥐", 11)], None),
    ("gym-2", 1, 47, 1, 190, [("차오꿀", 21), ("하데리어", 19), ("야나프", 18), ("단굴", 18)], None),
    ("gym-3", 2, 48, 2, 270, [("차오꿀", 25), ("야나키", 23), ("하데리어", 23), ("유토브", 22)], None),
    ("gym-4", 3, 49, 3, 360, [("차오꿀", 29), ("악비르", 29), ("하데리어", 27), ("유토브", 27)], None),
    ("gym-5", 4, 50, 4, 450, [("차오꿀", 33), ("악비르", 32), ("유토브", 31), ("야나키", 30)], None),
    ("gym-6", 5, 51, 5, 540, [("차오꿀", 35), ("악비르", 34), ("켄호로우", 33), ("파쪼옥", 33), ("바랜드", 33), ("야나키", 32)], None),
    ("gym-7", 6, 52, 6, 640, [("염무왕", 39), ("악비르", 38), ("전툴라", 37), ("켄호로우", 36), ("바랜드", 36), ("야나키", 36)], None),
    ("gym-8", 7, 53, 7, 740, [("염무왕", 43), ("악비아르", 42), ("전툴라", 41), ("바닐리치", 40), ("켄호로우", 40), ("야나키", 40)], None),
    ("league", 8, 59, 8, 860, [("염무왕", 50), ("악비아르", 49), ("전툴라", 48), ("배바닐라", 48), ("켄호로우", 47), ("야나키", 47)], None),
]

pokemon = get("/api/pokemon")
by_name = {p["name"]: p["id"] for p in pokemon}
locs = {l["id"]: l["name"] for l in get("/api/locations")}
wild = {}
for k, ids in enumerate(STAGES):
    for lid in ids:
        for p in get(f"/api/locations/{lid}/pokemon"):
            late = LATE.get(str(lid), {}).get(str(p["id"]))
            if late is not None and late >= 99:
                continue  # 그 장소에서는 못 잡음 (선물·교환, 또는 블랙·화이트에는 없음)
            wild.setdefault(p["id"], set()).add((max(k, late) if late is not None else k, lid))
pre = {}
for name in {n for s in SAVES for n, _ in s[5]}:
    d = get(f"/api/pokemon/{by_name[name]}")
    for r in d.get("evolution_chain") or []:
        pre[r["to"]["id"]] = (r["from"]["id"], r["condition"])
        d2 = get(f"/api/pokemon/{r['from']['id']}")
        for r2 in d2.get("evolution_chain") or []:
            pre[r2["to"]["id"]] = (r2["from"]["id"], r2["condition"])


def can_evolve(cond, stage, level):
    m = re.search(r"레벨\s*(\d+)", cond)
    if m:
        return int(m.group(1)) <= level
    if "통신" in cond:
        return False
    if "돌" in cond:
        return stage >= 2
    return True


def obtainable(pid, stage, level, places=None, depth=0):
    """(얻는 방법 설명) 또는 None"""
    if pid in STARTERS:
        return "시작 포켓몬"
    if GIFT.get(pid, 99) <= stage:
        return "꿈터에서 받음"
    spots = [lid for k, lid in wild.get(pid, ()) if (k <= stage if places is None else lid in places)]
    if spots and (pid not in pre or can_evolve(pre[pid][1], stage, level)):
        return "야생: " + ", ".join(locs[l] for l in spots[:3])
    if pid in pre and depth < 3:
        f, cond = pre[pid]
        how = obtainable(f, stage, level, places, depth + 1)
        if how and can_evolve(cond, stage, level):
            return f"{how} → 진화({cond})"
    return None


ok = True
out = []
for sid, stage, loc, badges, minutes, party, places in SAVES:
    rows = []
    for name, lv in party:
        pid = by_name[name]
        how = obtainable(pid, stage, lv, set(places) if places else None)
        ok &= how is not None
        rows.append({"pid": pid, "level": lv})
        print(f"  {sid:<7} {name:<6} Lv{lv:<3} {'✔ ' + how if how else '✘ 이 시점에 얻을 수 없음'}")
    out.append({"id": sid, "stage": stage, "location_id": loc, "location": locs[loc], "badges": badges, "play_minutes": minutes, "party": rows})
    print(f"{sid}: {locs[loc]} · 배지 {badges} · 파티 {len(rows)}마리")

json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("검증", "통과" if ok else "실패", "→", OUT)
