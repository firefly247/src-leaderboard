begin;

-- Remove the generic training photos. Keep the question-specific attachments.
update rowing_quiz.questions set image = '' where image in ('club-water', 'club-erg');

commit;
