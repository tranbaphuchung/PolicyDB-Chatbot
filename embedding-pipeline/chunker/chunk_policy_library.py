#!/usr/bin/env python3
"""
chunk_policy_library.py — batch structure-aware chunker for La Trobe Policy
Library HTML documents.

This is a thin entrypoint; the real implementation lives in the `chunker`
package next to this file:

  ./html_loader.py          HTML loading, doc title/id extraction
  ./tables.py               table detection and text serialization
  ./lists.py                <ol>/<ul> to bullet-text rendering
  ./common.py               small shared helpers (citations, trivia)
  ./walker.py               ChunkWalker: the DOM-walking state machine
  ./definitions_splitter.py post-pass that splits Definitions clauses
  ./validation.py           post-walk sanity checks
  ./document.py             chunk_policy_html(), the per-document glue
  ./cli.py                  manifest loading, batch driver, argparse

See each module's docstrings/comments for the reasoning behind specific
heuristics (notice banners, table-in-clause splitting, definition parsing,
etc).

Usage:
    # Single file
    python3 chunk_policy_library.py --input one_policy.html --output-dir ./chunks

    # Batch directory
    python3 chunk_policy_library.py --input-dir ./policy_html --output-dir ./chunks

    # With scraper manifest for policy ID / content-hash cross-referencing
    python3 chunk_policy_library.py --input-dir ./policy_html --output-dir ./chunks \\
        --manifest ./policy_html/manifest.csv
"""

from cli import main

if __name__ == "__main__":
    main()
