-- Rename seeded demo usernames; roles and passwords unchanged.

update users set username = 'liveuser' where username = 'owner';
update users set username = 'sandboxuser' where username = 'dev';
