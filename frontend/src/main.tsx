import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import "./styles/theme.css";
import "./styles/app.css";
import { setupMainBgm } from "./mainBgm";

// 모든 화면에 잔잔한 메인 BGM (첫 클릭·키 입력 때 시작, 대결 중에는 배틀 BGM으로 바뀜)
setupMainBgm();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
