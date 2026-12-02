-- The isolated backend bootstraps its own admin before Playwright runs this seed.
INSERT INTO app_user (full_name, email, password_hash, status, role_id, assigned_hotel_id)
SELECT fixture.full_name, fixture.email,
       (SELECT password_hash FROM app_user WHERE email = 'admin@luxstay.test'),
       'ACTIVE', role.id, fixture.hotel_id
FROM (VALUES
    ('Playwright Guest', 'guest@luxstay.test', 'ROLE_GUEST', NULL),
    ('Playwright Staff', 'staff@luxstay.test', 'ROLE_STAFF', 1)
) AS fixture(full_name, email, role_name, hotel_id)
JOIN role ON role.name = fixture.role_name;
