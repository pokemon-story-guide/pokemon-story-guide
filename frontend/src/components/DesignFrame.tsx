import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import "../styles/design.css";
import "../styles/game-theme.css";
import logoUrl from "../data/ui/logo.png";
import { toggleVersion, VERSION_LABEL } from "../lib/gameSave";
// 로고로 바꾼 버전을 진행 상태 API에도 저장하도록 진행 상태 모듈을 함께 불러옵니다.
import "../lib/progress";
import { playSound, SOUND_CHOOSE } from "../sound";

/** 목업 캔버스 크기 (1440×810). 창 크기에 맞춰 같은 비율로 줄입니다. */
const CANVAS_W = 1440;
const CANVAS_H = 810;

function fitCanvas(): { scale: number; x: number; y: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(1, vw / CANVAS_W, vh / CANVAS_H);
  return { scale, x: (vw - CANVAS_W * scale) / 2, y: (vh - CANVAS_H * scale) / 2 };
}

/** 목업 화면 한 장을 그대로 담는 틀. 안의 모든 규칙은 .dsg 아래에서만 적용됩니다. */
export function DesignFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [fit, setFit] = useState(fitCanvas);

  useEffect(() => {
    const onResize = () => setFit(fitCanvas());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div className="dsg-viewport">
      <div className={`dsg ${className}`} style={{ transform: `scale(${fit.scale})`, left: fit.x, top: fit.y }}>
        {children}
      </div>
    </div>
  );
}

/**
 * 위쪽 바의 PokéNav 로고를 누르면 블랙 ↔ 화이트 버전이 바뀝니다 (숨은 버튼, lib/gameSave.ts).
 * 메인 화면의 큰 로고는 바꾸지 않습니다. 바뀐 버전을 잠깐 알려 주는 작은 알림을 돌려줍니다.
 */
export function useVersionToggle() {
  const [note, setNote] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const toggle = () => {
    playSound(SOUND_CHOOSE);
    const v = toggleVersion();
    setNote({ text: `${VERSION_LABEL[v]} 버전`, key: Date.now() });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(null), 1600);
  };
  const toast = note && (
    <span key={note.key} className="version-toast" role="status">
      {note.text}
    </span>
  );
  return { toggle, toast };
}

/**
 * 목업의 상단 바: 로고만 가운데에 둡니다. 뒤로 가기 링크는 실제 이동을 위해 왼쪽에 추가했습니다.
 * 다른 화면에서 "돌아올 곳"을 넘겨받았으면(navigate의 state.backTo, 예: 맵 정보에서 고른 상태) 그곳으로 돌아갑니다.
 */
export function DesignTopbar({ backTo, backLabel = "뒤로" }: { backTo?: string; backLabel?: string }) {
  const { toggle, toast } = useVersionToggle();
  const from = useLocation().state as { backTo?: unknown; backLabel?: unknown } | null;
  const fromTo = typeof from?.backTo === "string" && /^\/(?!\/)/.test(from.backTo) ? from.backTo : null;
  const to = fromTo ?? backTo;
  const label = fromTo && typeof from?.backLabel === "string" ? from.backLabel : backLabel;
  return (
    <header className="topbar">
      {to && (
        <Link className="back" to={to}>
          ← {label}
        </Link>
      )}
      {/* 숨은 버튼: 위쪽 바의 PokéNav 로고를 눌렀을 때만 블랙 ↔ 화이트 */}
      <img className="brand" src={logoUrl} alt="PokéNav" onClick={toggle} />
      {toast}
    </header>
  );
}
