<div align="center">
  <img src="./public/logo.svg" alt="TerraMotion Logo" width="88" height="88" />
  <h1>TerraMotion</h1>
  <p><strong>역사 전용 모션 GIS 에디터 &amp; 뷰어 (Historical Motion GIS Editor &amp; Viewer)</strong></p>
  <p>
    현대 국경이 제거된 역사 백지도 위에서 시대별 영토 변화, 국경 모핑 애니메이션, 전투 작전 화살표 및 부대 이동을 감상하고 직접 제작·퀴즈로 학습할 수 있는 웹 스튜디오입니다.
  </p>
  <p>
    <a href="https://terramotion.vercel.app/" target="_blank"><strong>https://terramotion.vercel.app/</strong></a>
  </p>
</div>

---

## 주요 기능

### 1. 시작화면 & 프로젝트 관리
* **새 백지 프로젝트 생성:** 한반도, 중국·동아시아, 중동·서아시아, 유럽·지중해, 인도·남아시아, 동남아시아, 아프리카, 아메리카, 전 세계 9개 배경 권역 및 기원전(음수 연도 지원)~근현대 시대 범위 설정
* **내 프로젝트 목록:** 생성·포크·불러온 프로젝트를 `localStorage` + `IndexedDB(L2)`에 자동 저장하고 시작화면에서 **이어서 편집 / 뷰어 / 삭제** 지원
* **다크 / 라이트 테마:** 다크모드 기본 제공, 테마 전환 시 로고(`logo.svg` / `logo_light.svg`) 및 전체 UI 자동 전환

### 2. 뷰어 모드 (Viewer Mode) — 풀스크린 몰입형
* **커스텀 역사 백지도 3종:** 현대 국경·도로·라벨이 제거된 `지형 백지도`, `미니멀 음영`, `다크 아틀라스` 스타일 및 **현대 지도(OSM) 반투명 오버레이** 토글
* **전 세계 1:50m 실제 해안선 자동 클리핑:** `world-atlas` (`land-50m.json`) 육지 마스크 + `Turf.js bboxClip` 고속 클리핑으로 전 세계 어느 지역이든 실제 해안선에 맞춰 영토 절단
* **영토 상태 시각화:** 본국(`CORE` 단색), 점령지(`OCCUPIED` 대각선 빗금), 분쟁지(`DISPUTED` 교차 빗금), 불명확 국경(`UNCERTAIN` 점선 테두리) + 시대별 역사 도시/수도(`★`) 스마트 라벨링
* **국경 모핑 & 전투 애니메이션:** Web Worker(`morph.worker.ts`) 사전 정점 매칭 기반 60fps 국경 모핑, Catmull-Rom 곡선 작전 화살표(진격·후퇴·우회·해상), NATO 스타일 유닛 이동, 교전 파동 이펙트, 카메라 워킹
* **통합 검색 & 상세 드로어:** 국가·전투·사건·연도(`475`, `BC 37` 등) 검색, 객체 클릭 시 재생 자동 일시정지 후 상세 정보·관련 사건·연표 카드 표시, `?scenario=&time=&focus=` 시점 딥링크 복사

### 3. 에디터 모드 (Editor Mode) — Figma + 영상 편집기 스타일
* **어도비 스타일 베지어 펜툴 (`P`):** 클릭(직선 리니어) / 클릭+드래그(대칭 베지어 핸들) / `Alt`+드래그(핸들 꺾기) / 마지막 정점 클릭(직선 전환) / 다른 툴 전환 시 그리던 경계 유지
* **참조 이미지 오버레이 (따라 그리기):** 고지도·참고 지도 이미지 업로드 후 지도 캔버스 위 **이동(중앙)·크기(4모서리)·회전(상단)** 자유변형 핸들로 직접 배치 및 투명도 조절
* **벡터 공간 편집:** 자유곡선(`F`, 자동 정점 단순화), 영토 자르기(`S`, Boolean Split), 영토 합치기(`M`, Boolean Union), 인접 국경선 자석 스내핑, 기존 영토 정점(Vertex) 직접 편집
* **세력별 멀티트랙 타임라인:** 세력별 독립 영토 트랙 + 동일 세력 내 겹치는 키프레임 자동 서브 레인 분리(겹침 방지), 작전 화살표·교전 트랙, 현재 지도 뷰 캡처 카메라 워킹 트랙
* **내보내기 & 캐싱:** 편집용 `.terramotion.json` 내보내기/불러오기, 공유 아크 압축 **TopoJSON(`.topo.json`)** 배포 번들 내보내기, L1 메모리 LRU + L2 IndexedDB 캐싱

### 4. 인터랙티브 퀴즈 모드 (Map Quiz)
* **영토/위치 맞히기 (`LOCATE_TERRITORY`):** 라벨을 숨긴 지도에서 해당 국가 영토 클릭
* **시대 추론 퀴즈 (`GUESS_ERA`):** 국경선 배치만 보고 타임라인 슬라이더로 연도 추론
* **전투 맞히기 (`GUESS_BATTLE`):** 작전 화살표와 유닛 이동 루프 애니메이션을 보고 전투명 맞히기
* **국경 그리기 챌린지 (`DRAW_BORDER`):** 백지도 위에 펜툴/자유곡선으로 영토를 그리면 `Turf.js` **IoU(교집합/합집합)** 유사도로 채점 및 정답 비교 오버레이 표시

---

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| **프레임워크** | React 19, TypeScript 5, Vite 6, Tailwind CSS v4 |
| **상태 관리** | Zustand |
| **지도 엔진** | MapLibre GL JS v5 |
| **벡터 편집 & GIS** | 커스텀 Cubic Bézier Pen Controller, Terra Draw, Turf.js |
| **해안선 & 포맷** | Natural Earth 1:50m (`world-atlas`), GeoJSON, TopoJSON (`topojson-client` + 커스텀 양자화 인코더) |
| **성능 최적화** | Web Worker (`morph.worker.ts`), L1 LRU Cache, L2 IndexedDB Cache |
| **호스팅** | Vercel (`vercel.json`) |

---

## 디렉토리 구조

```text
TerraMotion/
├── public/                     # 파비콘, webmanifest, 다크/라이트 브랜드 로고 (logo.svg, logo_light.svg)
├── vercel.json                 # Vercel Vite SPA 리라이트 및 정적 자산 캐시 헤더 설정
└── src/
    ├── types/                  # 도메인 데이터 모델 (Entity, TerritoryKeyframe, Campaign, Project, QuizItem 등)
    ├── store/                  # Zustand 중앙 상태 스토어 (App, Timeline, Layer, Editor, Quiz)
    ├── data/                   # 삼국시대(370–668) 샘플 시나리오, 백지 프로젝트 팩토리, 9개 대륙/권역 프리셋
    ├── engine/
    │   ├── map/                # MapController, 커스텀 백지도, Territory/City/Battle/EventPin/ImageOverlay 레이어
    │   ├── gis/                # BezierPenController, TerraDrawManager, spatialOps(Turf), coastlineClipper, topojsonAdapter
    │   ├── animation/          # TimelineLoop, morphing(24단계 캐시 + 갭 브릿지), cameraScripting
    │   └── workers/            # morph.worker.ts (폴리곤 정점 리샘플링 및 최소 거리 회전 매칭)
    ├── services/               # projectStorage, timelineBridge(딥링크), L1 LRU / L2 IndexedDB 캐시
    └── components/
        ├── home/               # StartScreen (시작화면, 내 프로젝트 목록, 기능/사용법 안내)
        ├── map/                # MapCanvas
        ├── viewer/             # ViewerLayout, FloatingSearchAndLayers, ViewerTopActions, DetailDrawer, TimelineDock
        ├── editor/             # EditorLayout, EditorHeader, EditorLeftPanel, EditorInspector, MultiTrackTimeline
        ├── quiz/               # QuizHUD (4종 퀴즈 + IoU 채점 리포트)
        └── common/             # NewProjectModal, BrandLogo, ThemeToggleButton, YearInput
```

---

## 주요 단축키

| 단축키 | 동작 |
| --- | --- |
| `Space` | (뷰어) 타임라인 재생 / 일시정지 |
| `←` / `→` | (뷰어) 연도 ±5년 이동 (`Shift` 함께 누르면 ±1년) |
| `V` / `P` / `F` / `S` / `M` | (에디터) 선택 / 베지어 펜툴 / 자유곡선 / 자르기 / 합치기 |
| `Enter` / `Backspace` / `Esc` | (베지어 펜툴) 도형 완성 / 마지막 정점 취소 / 그리기 초기화 |
| `Alt + 드래그` | (베지어 펜툴) 출력 제어 핸들만 독립적으로 꺾기 |
| `Cmd/Ctrl + Z` / `Shift + Z` | (에디터) 실행 취소(Undo) / 다시 실행(Redo) |

---

### Vercel 배포
* **서비스 URL:** https://terramotion.vercel.app/
* 프로젝트 루트에 [vercel.json](./vercel.json)이 구성되어 있어 GitHub `main` 브랜치에 푸시하면 자동으로 배포됩니다.
