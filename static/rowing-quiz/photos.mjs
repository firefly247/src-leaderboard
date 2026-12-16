const club = 'https://github.com/firefly247/src-leaderboard/tree/main/static/club';
const commons = 'https://commons.wikimedia.org/wiki/File:';

export const photos = Object.freeze({
  'club-water': {path: '../club/club-water.webp', alt: '호수에서 훈련 중인 삼성조정클럽 크루',
    source: club, credit: '삼성조정클럽 · 홈페이지 수상 훈련 사진', rights: '클럽 홈페이지 기존 자산'},
  'club-race': {path: '../club/club-race.webp', alt: '대회에 참가한 삼성조정클럽 크루',
    source: club, credit: '삼성조정클럽 · 홈페이지 대회 사진', rights: '클럽 홈페이지 기존 자산'},
  'club-erg': {path: '../club/club-erg.webp', alt: '로잉머신으로 실내 훈련 중인 삼성조정클럽 회원들',
    source: club, credit: '삼성조정클럽 · 홈페이지 실내 훈련 사진', rights: '클럽 홈페이지 기존 자산'},
  'question-club-history': {path: './images/question-club-history.webp', alt: '선착장에서 파란 조정 보트와 함께 촬영한 삼성조정클럽 단체 사진',
    credit: '삼성조정클럽 단체 사진', rights: '운영진 제공'},
  'question-pm5': {path: './images/question-pm5.webp', alt: 'Concept2 PM5 화면 예시. 계산에는 문제에 적힌 페이스를 사용하세요.',
    credit: 'Concept2 PM5 참고 사진', rights: '운영진 제공'},
  'question-stroke-side': {path: './images/question-stroke-side.webp', alt: '호수에서 조정 보트에 탄 삼성조정클럽 회원들',
    credit: '삼성조정클럽 수상 훈련 사진', rights: '운영진 제공'},
  'question-founders': {path: './images/question-founders.webp', alt: '나란히 앉아 있는 삼성조정클럽 창단 멤버 두 사람',
    credit: '삼성조정클럽 창단 멤버 사진', rights: '운영진 제공'},
  eight: {path: './images/eight.webp', alt: '수상 조정 보트와 크루',
    source: commons + 'Rowing_eight.jpg', credit: 'Andrew McMillan · Rowing eight', rights: '퍼블릭 도메인'},
  scull: {path: './images/scull.webp', alt: '강에서 훈련 중인 로워와 보트 장비',
    source: commons + 'SL_Racing_single_scull_with_carbon_rigger_on_river.jpg',
    credit: 'TudorTulok · SL Racing single scull', rights: 'CC0 1.0'},
  erg: {path: './images/ergo.webp', alt: '플라이휠과 레일이 달린 Concept2 실내 조정 기구',
    source: commons + 'Concept_2_Indoor_Rowers.JPG', credit: 'Johnteslade · Concept2 Indoor Rower', rights: '퍼블릭 도메인'},
});
