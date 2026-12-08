-- Starter communities for Nexus, owned by @abhishek. Safe to re-run.
DO $$
DECLARE
  owner uuid;
  cid uuid;
  r record;
BEGIN
  SELECT id INTO owner FROM users WHERE handle = 'abhishek' LIMIT 1;
  IF owner IS NULL THEN RAISE EXCEPTION 'user abhishek not found'; END IF;

  FOR r IN SELECT * FROM (VALUES
    ('nexus-technology', 'Nexus Technology', 'AI, programming, data, cloud and gadgets. Share what you are building and learning.'),
    ('nexus-startups',   'Nexus Startups',   'Founders, makers and early teams in India. Ideas, launches, fundraising and lessons learned.'),
    ('nexus-careers',    'Nexus Careers',    'Jobs, interviews, skills and career advice for students and professionals.')
  ) AS t(handle, name, description)
  LOOP
    SELECT id INTO cid FROM communities WHERE handle = r.handle;
    IF cid IS NULL THEN
      INSERT INTO communities (handle, name, description, is_private, owner_id)
      VALUES (r.handle, r.name, r.description, FALSE, owner) RETURNING id INTO cid;
    END IF;
    INSERT INTO community_members (community_id, user_id, role)
    SELECT cid, owner, 'owner'
    WHERE NOT EXISTS (SELECT 1 FROM community_members WHERE community_id = cid AND user_id = owner);
    UPDATE communities SET member_count = (SELECT count(*) FROM community_members WHERE community_id = cid) WHERE id = cid;
  END LOOP;
END $$;

SELECT handle, name, member_count FROM communities WHERE handle LIKE 'nexus-%' ORDER BY handle;
