import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { MainMenuPage } from "./pages/MainMenuPage";
import { MapInfoPage } from "./pages/MapInfoPage";
import { PokemonDetailPage } from "./pages/PokemonDetailPage";
import { PokemonSearchPage } from "./pages/PokemonSearchPage";
import { EliteSelectPage } from "./pages/trainers/EliteSelectPage";
import { GymSelectPage } from "./pages/trainers/GymSelectPage";
import { NStoryPage } from "./pages/trainers/NStoryPage";
import { PlasmaSelectPage } from "./pages/trainers/PlasmaSelectPage";
import { TrainerCategoryPage } from "./pages/trainers/TrainerCategoryPage";
import { TrainerDetailPage } from "./pages/trainers/TrainerDetailPage";

/** 모의 전투 화면은 전투 엔진이 커서 따로 받습니다 (대결하기 창을 열 때 미리 받아 둠). */
const BattlePage = lazy(() => import("./pages/battle/BattlePage").then((m) => ({ default: m.BattlePage })));

export function App() {
  return (
    <Routes>
      <Route path="/" element={<MainMenuPage />} />

      <Route path="/map" element={<MapInfoPage />} />
      <Route path="/pokemon" element={<PokemonSearchPage />} />
      <Route path="/pokemon/:pokemonId" element={<PokemonDetailPage />} />

      <Route path="/trainers" element={<TrainerCategoryPage />} />
      <Route path="/trainers/gym" element={<GymSelectPage />} />
      <Route path="/trainers/elite" element={<EliteSelectPage />} />
      <Route path="/trainers/plasma" element={<PlasmaSelectPage />} />
      <Route path="/trainers/plasma/n" element={<NStoryPage />} />
      <Route path="/trainers/detail/:trainerId" element={<TrainerDetailPage />} />
      <Route
        path="/trainers/detail/:trainerId/battle"
        element={
          <Suspense fallback={null}>
            <BattlePage />
          </Suspense>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
