# Test fixtures

`sample-bible.sqlite` and `sample-not-bible.sqlite` are tiny original SQLite
databases generated for the Phase 1 importer tests (not copied from any
third-party project). `sample-bible.sqlite` has `book`/`verse` tables with
three public-domain KJV verses; `sample-not-bible.sqlite` has no verse table so
the importer's refusal path can be exercised.
