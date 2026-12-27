import { getResult, questions } from "./questions.mjs?v=6";

export function bindRankings(client, accessText) {
  const panel = document.querySelector("#rankings");
  const heading = document.querySelector("#rankings-title");
  const list = document.querySelector("#ranking-list");
  const status = document.querySelector("#ranking-status");
  let source;
  let sourceButton;
  let visit = 0;

  async function request(args) {
    const { data, error } = await client.rpc("rowing_test_rankings", args);
    if (error) throw error;
    if (!data.canOpen) throw new Error(accessText(data));
    return data;
  }

  function makeRankRow({ name, rank, score }) {
    const row = document.createElement("li");
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const memberInfo = document.createElement("span");
    memberInfo.className = "ranking-member";
    const member = document.createElement("strong");
    member.textContent = name;
    const grade = document.createElement("span");
    grade.className = "ranking-grade";
    grade.textContent = getResult(score).title;
    memberInfo.append(member, grade);
    const placing = document.createElement("span");
    placing.textContent = `${rank}위`;
    const points = document.createElement("span");
    points.textContent = `${score}점`;
    summary.append(placing, memberInfo, points);
    const detailStatus = document.createElement("p");
    detailStatus.className = "ranking-answer-status";
    detailStatus.setAttribute("role", "status");
    details.append(summary, detailStatus);
    row.append(details);

    let loaded = false;
    let loading = false;
    details.addEventListener("toggle", async () => {
      if (!details.open || loaded || loading) return;
      loading = true;
      detailStatus.textContent = "선택 답안을 불러오는 중…";
      try {
        const { attempt } = await request({ p_member_name: name });
        if (!attempt || attempt.score !== score) {
          detailStatus.textContent = "기록이 바뀌었습니다. 순위표를 다시 열어 주세요.";
          return;
        }
        if (!attempt.selections) {
          detailStatus.textContent = "이 기록에는 선택 답안이 저장되어 있지 않습니다.";
        } else {
          const answers = document.createElement("ol");
          answers.className = "ranking-answers";
          questions.forEach(({ title, choices }, index) => {
            const item = document.createElement("li");
            const question = document.createElement("strong");
            question.textContent = title;
            const selection = document.createElement("p");
            const choice = attempt.selections[index];
            selection.textContent = `${choice + 1}번 · ${choices[choice]}`;
            item.append(question, selection);
            answers.append(item);
          });
          detailStatus.replaceWith(answers);
        }
        loaded = true;
      } catch (error) {
        detailStatus.textContent = error instanceof Error && error.message
          ? error.message
          : "선택 답안을 불러오지 못했습니다. 이름을 다시 눌러 시도해 주세요.";
      } finally {
        loading = false;
      }
    });
    return row;
  }

  document.querySelectorAll("[data-open-rankings]").forEach(button => {
    button.addEventListener("click", async () => {
      const current = ++visit;
      sourceButton = button;
      source = button.closest("section");
      source.hidden = true;
      panel.hidden = false;
      heading.focus();
      list.replaceChildren();
      status.textContent = "순위를 불러오는 중…";
      try {
        const { entries } = await request();
        if (current !== visit) return;
        list.replaceChildren(...entries.map(makeRankRow));
        status.textContent = entries.length ? "" : "아직 응시 기록이 없습니다.";
      } catch (error) {
        if (current !== visit) return;
        status.textContent = error instanceof Error && error.message
          ? error.message
          : "순위를 불러오지 못했습니다. 돌아간 뒤 다시 시도해 주세요.";
      }
    });
  });

  document.querySelector("#close-rankings").addEventListener("click", () => {
    visit += 1;
    panel.hidden = true;
    source.hidden = false;
    sourceButton.focus();
  });
}
