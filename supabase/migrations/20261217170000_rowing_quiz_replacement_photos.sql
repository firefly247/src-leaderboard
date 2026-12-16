begin;

update rowing_quiz.questions as q
set image = photo.new_image
from (values
  (4, 'scull', 'question-water-stroke'),
  (6, 'erg', 'question-rowing-motion'),
  (7, 'eight', 'question-boat-detail'),
  (13, 'eight', 'question-race-start')
) as photo(id, previous_image, new_image)
where q.id = photo.id and q.image = photo.previous_image
  and (select count(*) from rowing_quiz.questions) = 15;

commit;
