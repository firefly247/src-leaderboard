# 2026 삼성조정클럽 조정력 고사

이벤트 주소는 배포 후 클럽 사이트의 `/src-leaderboard/static/rowing-quiz/`입니다. 기존 GitHub Pages 워크플로가 `static/`을 복사합니다. 퀴즈는 클럽 페이지와 동일한 Supabase SDK, 공개 키, 카카오 세션, 승인 회원 및 관리자 역할을 사용합니다.

## 변경 파일

| 파일 | 역할 |
| --- | --- |
| `static/rowing-quiz/` | 모바일 화면, 문제 진행과 결과, 순위와 관리자 조회, PNG 및 공유, 사진 출처 |
| `supabase/migrations/20261206090000_rowing_quiz.sql` | 독립 스키마 및 호출 권한, 1회 응시, 서버 채점과 순위, 정답 공개 시각 |
| `supabase/migrations/20261206120000_rowing_quiz_member_entry.sql` | 회원명 자동 사용, 승인 회원 전용 순위 |
| `supabase/migrations/20261206130000_rowing_quiz_question_count.sql` | 25문항 지원, 응시별 문항 수로 진행률과 점수 산정 |
| `supabase/migrations/20261216120000_rowing_quiz_retake.sql` | 재응시, 회원별 최고 기록 순위, 관리자 초기화 |
| `supabase/migrations/20261216130000_rowing_quiz_visibility.sql` | 관리자의 회원 공개 전환 및 홈페이지 입장 권한 확인 |
| `supabase/migrations/20261217120000_rowing_quiz_shortlist.sql` | 15문항 운영본, 검토표 순서 출제, 2~4개 보기 지원 |
| `supabase/migrations/20261217130000_rowing_quiz_training_photos.sql` | 공용 훈련 사진 제거 |
| `supabase/migrations/20261217140000_rowing_quiz_start_results.sql` | 시작 화면에서 새 응시와 최근 완료 결과를 각각 선택 |
| `supabase/migrations/20261217150000_rowing_quiz_restart.sql` | Go로 새 응시 시작, 미완료 응시는 중단 상태로 기록 |
| `supabase/migrations/20261217160000_rowing_quiz_reviewed_choices.sql` | 새 응시에서 검토한 8문항의 보기 순서를 고정 |
| `supabase/migrations/20261217180000_rowing_quiz_immediate_review.sql` | 완료한 응시의 정답과 해설을 바로 표시 |
| `scripts/prepare_rowing_quiz.mjs` | 검토용 Markdown과 검증된 SQL 문항 파일 생성 |
| `scripts/preview_rowing_quiz.mjs` | 루프백 전용 미리보기 서버와 퀴즈용 임시 DB |
| `tests/rowing-quiz.test.js`, `tests/fixtures/rowing-quiz-db.mjs`, `scripts/test_rowing_quiz_browser.mjs` | SQL 및 브라우저 회귀 검증 |

## 검토 자료와 로컬 실행

공개 저장소에는 연습용 문항으로 테스트하는 코드가 있습니다. 실제 15문항과 SQL은 `.local/rowing-quiz/shortlist/`에, 사진이 포함된 검토표는 `.local/rowing-quiz/question-review-shortlist.md`에 있습니다. 이 파일들은 운영진 검토 자료로 취급합니다.

검토표에는 원문, 네 선택지, 정답, 해설, 난이도, 근거 링크, 사진 출처와 권리가 함께 표시됩니다. 클럽 문항은 홈페이지의 창단·훈련·연혁과 저장소 대회 기록을 대조했습니다. 클럽 사진은 같은 홈페이지에서 쓰는 기존 사진이며, 별도의 공개 라이선스 표기는 확인되지 않았습니다. 추가 사진은 Wikimedia Commons의 퍼블릭 도메인 또는 CC0 파일을 900×640 이내의 WebP로 변환했습니다. 각 사진의 크기는 100 KiB 미만입니다.

Node.js와 `@electric-sql/pglite`의 `dist/index.js` 경로가 필요합니다. 네 번째 명령에서 문항 파일 인수를 생략하면 공개 연습 문항을 사용합니다. 로컬 DB는 실행 프로세스에만 저장됩니다.

```powershell
node scripts/prepare_rowing_quiz.mjs .local/rowing-quiz/shortlist/questions.json
$env:ROWING_QUIZ_PGLITE = ".local/pglite/package/dist/index.js"
node --test tests/*.test.js
node scripts/preview_rowing_quiz.mjs $env:ROWING_QUIZ_PGLITE .local/rowing-quiz/shortlist/questions.json
```

미리보기 주소는 `http://127.0.0.1:8046/static/rowing-quiz/`입니다.

브라우저 테스트 추가 인수는 설치한 Playwright의 `index.mjs`와 Chrome 실행 파일 경로입니다. Chrome 경로를 생략하면 Playwright 기본 Chromium을 사용합니다.

```powershell
node scripts/test_rowing_quiz_browser.mjs $env:ROWING_QUIZ_PGLITE <Playwright-index.mjs> <Chrome.exe> .local/rowing-quiz/shortlist/questions.json
```

## 이벤트 운영

클럽 홈페이지에 로그인하면 이벤트 안내가 나타납니다. 관리자는 안내 카드에서 전체 회원 공개와 관리자만 보기를 전환할 수 있습니다. 전체 회원 공개로 전환하면 승인 회원이 응시할 수 있습니다. 미래 마감 시각이 설정되어 있으면 해당 시각을 따르며, 마감 시각이 없으면 관리자가 다시 제한할 때까지 공개됩니다. 관리자만 보기에서는 일반 회원에게 오픈 전 안내가 표시됩니다. 관리자 미리보기 응시와 순위는 정식 이벤트와 별도로 저장됩니다.

승인 회원은 로그인한 회원 계정으로 이벤트 기간에 여러 번 응시할 수 있습니다. 문제 화면을 새로고침하면 진행 중인 응시를 이어가며, 시작 화면에서 Go를 누르면 1번부터 새로 시작합니다. 서버가 문항과 선택지 순서를 결정하고 10초 안에 수신한 답만 채점합니다. 시간 초과에는 10초를 더하며, 정답 수를 100점으로 환산해 반올림합니다. 순위에는 회원별 최고 기록 한 건이 반영되며, 동점이면 총 응답 시간이 짧은 순서로 정렬합니다. 두 값이 모두 같으면 공동 순위입니다. 응시는 시작 10분 뒤 만료됩니다.

관리자 결과 화면에서 각 응시를 확인하고, 확인 대화상자를 거쳐 현재 모드의 응시 기록과 순위를 초기화할 수 있습니다.

완주자는 점수와 등급을 즉시 볼 수 있고, **정답 보기**를 누르면 본인의 답안과 정답, 해설이 표로 열립니다. 승인 회원 전용 순위에는 회원명, 점수와 응답 시간을 표시합니다. 관리자는 같은 이벤트 화면의 **응시 이력**에서 회원명, 완료 여부, 문항 진행, 점수와 시작 시간을 조회합니다.

### 설치 및 정식 이벤트 전환

1. 확인할 Supabase 환경에 미적용 퀴즈 migration을 순서대로 적용합니다. 운영 문항은 검토가 끝난 `.local/rowing-quiz/shortlist/seed.sql`을 DB 소유자 권한으로 실행해 넣습니다. 기존 응시 기록이 있는 환경에서는 시드 변경이 차단됩니다.
2. Supabase Auth의 리디렉션 허용 목록에 배포할 퀴즈의 정확한 주소를 추가합니다. 운영 주소는 `https://firefly247.github.io/src-leaderboard/static/rowing-quiz/`입니다. 정식 회원과 관리자 계정으로 별도 환경에서 OAuth와 결과 조회를 확인합니다.
3. 직접 카카오톡 공유에는 `static/rowing-quiz/config.js`의 `kakaoShareKey`에 앱의 **공개 JavaScript 키**를 지정합니다. 카카오 개발자 콘솔의 JavaScript SDK 도메인과 제품 링크 웹 도메인으로 배포 호스트를 등록합니다. 키가 비어 있으면 휴대전화 공유 메뉴를 열며, 메뉴를 사용할 수 없으면 카카오톡에 붙여 넣을 공유 문구와 링크를 복사합니다. 직접 공유 템플릿은 점수·등급·이벤트 링크를 전송하며, 결과 PNG는 저장하거나 지원되는 휴대전화 공유 메뉴에서 첨부할 수 있습니다. [카카오톡 공유 설정 안내](https://developers.kakao.com/docs/ko/tutorial/js-share)
4. 정식 오픈 시에는 홈페이지 안내 버튼의 관리자 전용 조건을 해제하고, 아래 예시의 시각을 확정된 한국시간으로 바꿔 적용합니다. 기본값인 `admin_only = true`에서는 일정 없이 관리자 미리보기가 가능합니다.

```sql
-- 예시 시각입니다. 확정된 한국시간으로 교체한 뒤 실행합니다.
insert into rowing_quiz.event (id, opens_at, closes_at, admin_only)
values (true, '2026-12-19 19:00:00+09'::timestamptz, '2026-12-19 19:30:00+09'::timestamptz, false)
on conflict (id) do update
  set opens_at = excluded.opens_at, closes_at = excluded.closes_at, admin_only = excluded.admin_only;
```
