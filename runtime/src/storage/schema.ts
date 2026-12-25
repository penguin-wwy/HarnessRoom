/** Private data format. Its version is independent of RoomHost and AgentServer IPC. */
export const applicationId = 0x41524f4d
export const schemaVersion = 4

interface Table {
  name: 'messages' | 'deliveries'
  definition: string
  indexes: string
}

const tableDDL = ({ name, definition, indexes }: Table) => 'CREATE TABLE ' + name + definition + '\n' + indexes

const messages: Table = {
  name: 'messages',
  definition: `(
  room TEXT NOT NULL REFERENCES rooms, msg TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq>0),
  origin TEXT NOT NULL CHECK(origin IN ('user','transfer','final','legacy','coordinator')),
  root TEXT, parent TEXT, execution TEXT, body TEXT NOT NULL CHECK(json_valid(body)),
  PRIMARY KEY(room,msg), UNIQUE(room,seq),
  FOREIGN KEY(room,root) REFERENCES messages(room,msg),
  FOREIGN KEY(room,parent) REFERENCES messages(room,msg),
  FOREIGN KEY(room,execution) REFERENCES executions(room,execution) DEFERRABLE INITIALLY DEFERRED
) STRICT;`,
  indexes: `CREATE UNIQUE INDEX one_final ON messages(room,execution) WHERE origin='final';`,
}

const deliveries: Table = {
  name: 'deliveries',
  definition: `(
  room TEXT NOT NULL, task TEXT PRIMARY KEY, msg TEXT NOT NULL, group_id TEXT NOT NULL, member TEXT NOT NULL,
  root TEXT, ticket INTEGER NOT NULL, state TEXT NOT NULL, execution TEXT, payload TEXT NOT NULL CHECK(json_valid(payload)),
  UNIQUE(room,task), UNIQUE(room,task,member),
  FOREIGN KEY(room,member) REFERENCES members(room,member),
  FOREIGN KEY(room,msg) REFERENCES messages(room,msg),
  FOREIGN KEY(room,root) REFERENCES budgets(room,root),
  FOREIGN KEY(room,task,execution) REFERENCES executions(room,task,execution) DEFERRABLE INITIALLY DEFERRED
) STRICT;`,
  indexes: `CREATE UNIQUE INDEX direct_delivery ON deliveries(room,msg,group_id,member)
  WHERE json_extract(payload,'$.assignment.planId') IS NULL;
CREATE UNIQUE INDEX planned_call ON deliveries(room,json_extract(payload,'$.assignment.planId'),
  json_extract(payload,'$.assignment.nodeId'),json_extract(payload,'$.assignment.rounds'))
  WHERE json_extract(payload,'$.assignment.planId') IS NOT NULL;
CREATE INDEX fifo ON deliveries(room,member,ticket) WHERE state='accepted';`,
}

// v4 extends message origins and replaces the all-deliveries unique key.
// Both tables preserve v3 column order and all referenced primary keys.
export const upgradeTables = [messages, deliveries] as const

export const schema = `
CREATE TABLE metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE rooms(
  room TEXT PRIMARY KEY, name TEXT NOT NULL, header TEXT NOT NULL CHECK(json_valid(header)),
  revision INTEGER NOT NULL, event_seq INTEGER NOT NULL DEFAULT 0, archived_at TEXT
) STRICT;
CREATE INDEX archives ON rooms(archived_at DESC,room DESC) WHERE archived_at IS NOT NULL;
CREATE TABLE members(
  room TEXT NOT NULL REFERENCES rooms, member TEXT PRIMARY KEY, handle TEXT NOT NULL,
  ordinal INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)), removed_at TEXT,
  UNIQUE(room,member)
) STRICT;
CREATE UNIQUE INDEX active_handle ON members(room,handle) WHERE removed_at IS NULL;
CREATE TABLE bindings(
  room TEXT NOT NULL, member TEXT NOT NULL, binding TEXT PRIMARY KEY,
  generation INTEGER NOT NULL, backend TEXT NOT NULL, ref TEXT CHECK(json_valid(ref)), ended_at TEXT,
  UNIQUE(room,member,generation), UNIQUE(room,member,binding),
  FOREIGN KEY(room,member) REFERENCES members(room,member)
) STRICT;
CREATE UNIQUE INDEX active_binding ON bindings(room,member) WHERE ended_at IS NULL;

${tableDDL(messages)}
CREATE TABLE segments(
  room TEXT NOT NULL, msg TEXT NOT NULL, segment TEXT NOT NULL, group_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL, recipients TEXT NOT NULL CHECK(json_valid(recipients)),
  PRIMARY KEY(room,msg,segment), UNIQUE(room,msg,ordinal),
  FOREIGN KEY(room,msg) REFERENCES messages(room,msg)
) STRICT;
CREATE TABLE budgets(
  room TEXT NOT NULL, root TEXT NOT NULL, remaining INTEGER NOT NULL CHECK(remaining BETWEEN 0 AND 24),
  PRIMARY KEY(room,root), FOREIGN KEY(room,root) REFERENCES messages(room,msg)
) STRICT;
${tableDDL(deliveries)}
CREATE TABLE executions(
  room TEXT NOT NULL, task TEXT NOT NULL, member TEXT NOT NULL, execution TEXT PRIMARY KEY,
  attempt INTEGER NOT NULL, binding TEXT NOT NULL, owner TEXT NOT NULL, admission TEXT,
  server_generation TEXT, session_generation TEXT, native_turn TEXT, phase TEXT NOT NULL,
  outcome TEXT, ack TEXT NOT NULL DEFAULT 'none' CHECK(ack IN ('none','pending','confirmed','detached')),
  started INTEGER, ended INTEGER, signature TEXT, UNIQUE(room,execution), UNIQUE(room,task,execution),
  UNIQUE(room,task,attempt), FOREIGN KEY(room,task,member) REFERENCES deliveries(room,task,member),
  FOREIGN KEY(room,member,binding) REFERENCES bindings(room,member,binding)
) STRICT;
CREATE UNIQUE INDEX running_member ON executions(room,member)
  WHERE phase IN ('prepared','busy','intent','accepted','cancelling','interrupted');
CREATE INDEX pending_ack ON executions(owner) WHERE ack='pending';
CREATE TABLE interactions(
  room TEXT NOT NULL, execution TEXT NOT NULL, interaction TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('approval','input')),
  state TEXT NOT NULL CHECK(state IN ('pending','submitting','submitted','resolved','expired','unknown')),
  revision INTEGER NOT NULL, decision TEXT CHECK(decision IN ('allow_once','deny','answered')),
  PRIMARY KEY(room,interaction), FOREIGN KEY(room,execution) REFERENCES executions(room,execution)
) STRICT;
CREATE TABLE events(
  room TEXT NOT NULL REFERENCES rooms, n INTEGER NOT NULL, recorded TEXT NOT NULL, kind TEXT NOT NULL,
  root TEXT, msg TEXT, task TEXT, execution TEXT, interaction TEXT, member TEXT, detail TEXT,
  PRIMARY KEY(room,n), FOREIGN KEY(room,msg) REFERENCES messages(room,msg),
  FOREIGN KEY(room,task) REFERENCES deliveries(room,task),
  FOREIGN KEY(room,execution) REFERENCES executions(room,execution),
  FOREIGN KEY(room,interaction) REFERENCES interactions(room,interaction)
) STRICT;
CREATE INDEX root_history ON events(room,root,n);
CREATE INDEX task_history ON events(room,task,n);
CREATE TABLE commands(
  room TEXT NOT NULL REFERENCES rooms, actor TEXT NOT NULL, request TEXT NOT NULL, digest TEXT NOT NULL,
  msg TEXT NOT NULL, PRIMARY KEY(room,actor,request), FOREIGN KEY(room,msg) REFERENCES messages(room,msg)
) STRICT;
`
