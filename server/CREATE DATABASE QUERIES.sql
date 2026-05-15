-- Nodes Table

CREATE TABLE graph_nodes  (
	id SERIAL PRIMARY KEY,
	label VARCHAR(128) NOT NULL,
	type VARCHAR(128),
	x INT NOT NULL,
	y INT NOT NULL,
	icon VARCHAR(128),
	start_unlocked BOOLEAN NOT NULL DEFAULT false,
	acquired BOOLEAN NOT NULL DEFAULT false,
	summary VARCHAR(500) NOT NULL Default '',
	details jsonb NOT NULL DEFAULT '[]'::jsonb,
	created_at DATE NOT NULL,
	modified_at DATE
)

DROP TABLE graph_nodes

insert into graph_nodes (
  id,
  label,
  type,
  x,
  y,
  icon,
  start_unlocked,
  acquired,
  summary,
  details,
  created_at
)
values
  (
    1,
    'Passport',
    'Owned document',
    21,
    48,
    'FileBadge',
    true,
    true,
    'Your first verified identity anchor. It can unlock identity workflows and travel steps.',
    '["Photo identity", "Government issued", "Travel credential"]'::jsonb,
	'1995/01/01'
  ),
  (
    2,
    'Pictures',
    'Application asset',
    36,
    22,
    'Camera',
    true,
    true,
    'Passport-style photos used in applications that need a current visual identity.',
    '["Recent", "Correct dimensions", "Clear facial image"]'::jsonb,
	'1995/01/01'
  ),
  (
    3,
    'Driver''s License',
    'Unlockable document',
    67,
    52,
    'IdCard',
    false,
    false,
    'Unlocked once your passport and pictures are ready. Click it when orange to acquire it.',
    '["Driving eligibility", "Photo ID", "Local licensing"]'::jsonb,
	'1995/01/01'
  );

SELECT
	*
FROM
	graph_nodes




-- Relationships table


CREATE TABLE graph_requirements (
	node_id INT NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
	requirement_id INT NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
	relationship_label VARCHAR(128) NOT NULL,
	PRIMARY KEY (node_id, requirement_id)
)

DROP TABLE graph_requirements

insert into graph_requirements (
  node_id,
  requirement_id,
  relationship_label
)
values
  (
    3,
    1,
    'required for'
  ),
  (
    3,
    2,
    'required for'
  );

SELECT
	*
FROM
	graph_requirements
