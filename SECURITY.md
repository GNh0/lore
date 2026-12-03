# Security policy

Report suspected vulnerabilities privately using [Report a vulnerability](https://github.com/GNh0/lore/security/advisories/new).
Include the LORE version, operating system, affected command or tool, and a minimal reproduction with invented data. Do not attach real documents, connections, credentials, or project files. Use public issues for ordinary bugs only.

## Data boundary

LORE stores operating documents, change history, evidence ledgers, and supplied schema and code-master snapshots. LORE does not connect to a project database. Supply schema metadata, code definitions, or aggregate results only—not project data rows or credentials.

LORE rejects recognized secret patterns, including connection strings, credential assignments, and private keys, in supported text and metadata inputs. Connection documents also reject recognizable endpoint URLs, network paths, and email addresses. These checks do not guarantee redaction and do not inspect image pixels. Review all input, captures, and exported copies before sharing them.
