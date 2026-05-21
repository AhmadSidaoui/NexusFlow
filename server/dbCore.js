import pg from "pg";

const { Pool } = pg;
const hasDatabase = Boolean(process.env.DATABASE_URL);

export const pool = hasDatabase
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.PGSSL === "true" || process.env.DATABASE_URL?.includes("render.com")
          ? { rejectUnauthorized: false }
          : undefined,
    })
  : null;

export async function syncGraphNodeSequence(client) {
  await client.query(`
    select setval(
      pg_get_serial_sequence('graph_nodes', 'id'),
      coalesce((select max(id) from graph_nodes), 1),
      true
    )
  `);
}

export async function migrate() {
  if (!pool) return;

  await pool.query(`
    create table if not exists users (
      id serial primary key,
      email varchar(255) not null unique,
      password_hash varchar(128) not null,
      password_salt varchar(64) not null,
      created_at timestamptz not null default now()
    );

    create table if not exists user_sessions (
      id serial primary key,
      user_id int not null references users(id) on delete cascade,
      token_hash varchar(128) not null unique,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    );

    create table if not exists graph_nodes (
      id serial primary key,
      user_id int references users(id) on delete cascade,
      label varchar(128) not null,
      type varchar(128) default 'Custom node',
      x int not null,
      y int not null,
      icon varchar(128) default 'CircleDot',
      start_unlocked boolean not null default false,
      acquired boolean not null default false,
      summary varchar(500) not null default '',
      details jsonb not null default '[]'::jsonb,
      created_at date not null default current_date,
      modified_at date
    );

    create table if not exists graph_requirements (
      node_id int not null references graph_nodes(id) on delete cascade,
      requirement_id int not null references graph_nodes(id) on delete cascade,
      relationship_label varchar(128) not null default 'required for',
      primary key (node_id, requirement_id)
    );
  `);

  await pool.query("alter table graph_nodes add column if not exists user_id int references users(id) on delete cascade");
  await pool.query("create index if not exists graph_nodes_user_id_idx on graph_nodes(user_id)");
  await pool.query("create index if not exists user_sessions_token_hash_idx on user_sessions(token_hash)");
}

export async function seedIfEmpty() {
  // Graph data is now user-owned, so new users start with an empty graph unless
  // they restore a backup or generate nodes.
}
