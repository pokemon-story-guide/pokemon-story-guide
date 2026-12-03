/**
 * 포켓몬 상세의 짧은 설명.
 * 서버에 설명 문장이 없어서, 포켓몬 API에서 받은 정보(타입, 진화, 종족값 합계)와 출현 장소 API로 문장을 만듭니다.
 * 지어낸 내용 없이 받은 값만 씁니다.
 */
import type { Location, PokemonDetail } from "../api/client";
import { typeLabel } from "./pokemon";

/** 받침이 있으면 a, 없으면 b (예: josa("뚜꾸리", "이", "가") → "뚜꾸리가") */
function josa(word: string, a: string, b: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const has = code >= 0 && code <= 11171 && code % 28 !== 0;
  return word + (has ? a : b);
}

/** "으로/로": ㄹ 받침과 받침 없음은 "로" */
function ro(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const jong = code >= 0 && code <= 11171 ? code % 28 : 0;
  return word + (jong === 0 || jong === 8 ? "로" : "으로");
}

/** 진화 조건을 문장으로 (예: "레벨 39" → "레벨 39에", "물의돌" → "물의돌을 쓰면") */
function when(condition: string): string {
  if (/^레벨\s*\d+$/.test(condition)) return `${condition}에`;
  if (condition.includes("통신")) return "통신 교환으로";
  if (condition.includes("친밀")) return "친밀도가 높아지면";
  if (condition.endsWith("돌")) return `${josa(condition, "을", "를")} 쓰면`;
  return `${condition} 조건으로`;
}

export function pokemonDescription(pokemon: PokemonDetail, places: readonly Location[]): string {
  // 이름은 바로 위에 크게 나오므로 문장에서는 빼고, 분류·특성 칸과 같은 크기(세 줄)에 들어가게 짧게 씁니다.
  const parts: string[] = [`${pokemon.types.map(typeLabel).join("·")} 타입 포켓몬입니다.`];

  const chain = pokemon.evolution_chain ?? [];
  const from = chain.find((r) => r.to.id === pokemon.id);
  const to = chain.filter((r) => r.from.id === pokemon.id);
  if (from && to.length > 0) {
    parts.push(`${from.from.name}에서 ${when(from.condition)} 진화했고, ${when(to[0].condition)} ${ro(to[0].to.name)} 진화합니다.`);
  } else if (from) {
    parts.push(`${from.from.name}에서 ${when(from.condition)} 진화한 최종 모습입니다.`);
  } else if (to.length > 0) {
    parts.push(`${when(to[0].condition)} ${ro(to[0].to.name)} 진화합니다.`);
  } else {
    parts.push("진화하지 않습니다.");
  }

  const where =
    places.length === 0 ? "야생에서는 만날 수 없습니다" : places.length === 1 ? `${places[0].name}에서 만날 수 있습니다` : `${places[0].name} 등 ${places.length}곳에서 만날 수 있습니다`;
  parts.push(`종족값 합계 ${pokemon.base_stat_total} · ${where}.`);
  return parts.join(" ");
}

/** 분류·특성·키·몸무게. 서버 API에 네 값이 모두 생기면 설명 대신 이 칸을 보여 줍니다 (지금은 API에 없음). */
export interface PokemonFacts {
  category: string;
  ability: string;
  height: string;
  weight: string;
}

export function factsOf(pokemon: PokemonDetail): PokemonFacts | null {
  const p = pokemon as PokemonDetail & Partial<Record<keyof PokemonFacts, unknown>>;
  const keys: (keyof PokemonFacts)[] = ["category", "ability", "height", "weight"];
  if (!keys.every((k) => p[k] !== undefined && p[k] !== null && p[k] !== "")) return null;
  return { category: String(p.category), ability: String(p.ability), height: String(p.height), weight: String(p.weight) };
}
