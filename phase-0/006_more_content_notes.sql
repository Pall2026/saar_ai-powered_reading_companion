-- UP
-- Add additional content_note values while keeping all existing notes intact.
UPDATE books SET content_note = 'violence, suicide, death'
  WHERE owner_id IS NULL AND (content_note IS NULL OR btrim(content_note) = '')
    AND lower(title) IN ('and then there were none', 'the murder of roger ackroyd');

UPDATE books SET content_note = 'violence, death'
  WHERE owner_id IS NULL AND (content_note IS NULL OR btrim(content_note) = '')
    AND lower(title) IN (
      'murder on the orient express',
      'the da vinci code',
      'the hound of the baskervilles',
      'the adventures of sherlock holmes',
      'animal farm',
      'the room on the roof'
    );

UPDATE books SET content_note = 'illness, death'
  WHERE owner_id IS NULL AND (content_note IS NULL OR btrim(content_note) = '')
    AND lower(title) = 'before the coffee gets cold';

UPDATE books SET content_note = 'death'
  WHERE owner_id IS NULL AND (content_note IS NULL OR btrim(content_note) = '')
    AND lower(title) IN ('interpreter of maladies', 'malgudi days', 'autobiography of a yogi');

UPDATE books SET content_note = 'animal death'
  WHERE owner_id IS NULL AND (content_note IS NULL OR btrim(content_note) = '')
    AND lower(title) = 'the old man and the sea';

-- DOWN
-- UPDATE books SET content_note = NULL
--   WHERE owner_id IS NULL AND lower(title) IN (
--     'and then there were none', 'the murder of roger ackroyd',
--     'murder on the orient express', 'the da vinci code',
--     'the hound of the baskervilles', 'the adventures of sherlock holmes',
--     'animal farm', 'the room on the roof',
--     'before the coffee gets cold',
--     'interpreter of maladies', 'malgudi days', 'autobiography of a yogi',
--     'the old man and the sea'
--   );
