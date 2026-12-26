export const questions = [
  {
    title: "내 앞에 키 큰 사람이 걸어가고 있으면 나는?",
    choices: [
      "아무 생각도 하지 않는다.",
      "저 사람은 키가 크구나 하고 생각한다.",
      "조정하기 딱 좋은 키구나 하고 생각한다.",
      "삼성조정클럽에 가입시켜야겠다고 생각한다.",
    ],
  },
  {
    title: "여행 중 잔잔한 호수를 보면?",
    choices: [
      "물이 예쁘다. 사진 한 장 찍자.",
      "여기서 산책하면 좋겠다.",
      "오늘 여기서 배 타면 진짜 잘 나가겠는데?",
      "지도부터 열어서 배 내릴 곳을 찾는다.",
    ],
  },
  {
    title: "금요일 밤, 내일 아침에 비가 그쳤다는 예보를 보면?",
    choices: [
      "내일은 우산 안 챙겨도 되겠네.",
      "미뤄 둔 산책이나 갈까?",
      "바람도 잦아들면 배 타기 좋겠는데?",
      "단톡방에 “내일 아침 배 띄우나요?” 하고 묻는다.",
    ],
  },
  {
    title: "헬스장에 로잉머신이 비어 있으면?",
    choices: [
      "지나쳐서 하던 운동을 한다.",
      "워밍업으로 5분만 탄다.",
      "모니터를 켜고 오늘 페이스를 확인한다.",
      "잠깐 타러 왔다가 2,000m 기록을 재고 있다.",
    ],
  },
  {
    title: "차에서 방향지시등 소리가 일정하게 들리면?",
    choices: [
      "신호가 바뀔 때까지 기다린다.",
      "노래 박자랑 묘하게 맞는다고 생각한다.",
      "이 박자면 스트로크 몇 개쯤 나올지 세어 본다.",
      "속으로 “하나, 둘. 리커버리 천천히” 하고 구령을 넣는다.",
    ],
  },
  {
    title: "친구가 주말 오전에 브런치를 먹자고 하면?",
    choices: [
      "좋아. 몇 시에 볼까?",
      "늦잠 자고 11시쯤 보자고 한다.",
      "훈련 끝나고 합류하겠다고 한다.",
      "“브런치 전에 배 한 번 타 볼래?” 하고 제안한다.",
    ],
  },
  {
    title: "휴대폰에 사진이 너무 많아서 정리하다 보면?",
    choices: [
      "흔들린 사진부터 지운다.",
      "비슷한 사진은 제일 잘 나온 것만 남긴다.",
      "조정 사진은 그날 생각나서 웬만하면 남긴다.",
      "자세가 잘못 나온 사진도 남긴다. 다음에 고쳐야 하니까.",
    ],
  },
  {
    title: "내 인스타 피드는?",
    choices: [
      "친구들 일상과 맛집 사진이 대부분이다.",
      "운동 영상이 가끔 뜬다.",
      "조정 영상이 뜨면 멈춰서 보고, 따라 해 볼 만한 건 저장한다.",
      "이제 해외 조정클럽도 어디서 훈련하는지 알 정도로 자주 본다.",
    ],
  },
  {
    title: "여행 숙소를 두 곳 중 한 곳으로 골라야 한다.",
    choices: [
      "침대가 편해 보이는 곳을 고른다.",
      "조식이 맛있어 보이는 곳을 고른다.",
      "근처에 조정장이 있는지 지도에서 확인한다.",
      "숙소보다 현지 조정클럽의 게스트 세션부터 알아본다.",
    ],
  },
  {
    title: "처음 만난 사람이 “주말에 뭐 하세요?”라고 물으면?",
    choices: [
      "그때그때 다르다고 답한다.",
      "운동도 하고 쉰다고 답한다.",
      "조정을 한다고 답한다.",
      "5분 뒤 상대방 휴대폰에 삼성조정클럽 링크가 도착해 있다.",
    ],
  },
];

const types = [
  { minimum: 26, title: "삼조클 스카우터", description: "오늘도 길에서 새 크루를 발견했다.", illustration: "scout" },
  { minimum: 21, title: "조정 덕후", description: "인스타에 조정 영상이 뜨면 나도 모르게 자세부터 본다.", illustration: "enthusiast" },
  { minimum: 16, title: "주말 크루", description: "토요일 약속은 일단 훈련 시간부터 확인한다.", illustration: "crew" },
  { minimum: 11, title: "입문 로워", description: "헬스장 로잉머신이 비어 있으면 5분쯤 타 본다.", illustration: "beginner" },
  { minimum: 6, title: "호숫가 관찰자", description: "잔잔한 호수를 보면 여기서 배를 타면 어떨지 궁금해진다.", illustration: "observer" },
  { minimum: 0, title: "육지파", description: "호수는 산책 코스, 주말 아침은 이불 속.", illustration: "land" },
];

export function getResult(answers) {
  // The four choices are ordered by how much rowing features in the response.
  const score = answers.reduce((total, choiceIndex) => total + choiceIndex, 0);
  return { score, ...types.find(({ minimum }) => score >= minimum) };
}
