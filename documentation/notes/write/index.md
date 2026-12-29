---
title: Write
logo: pen-line
navTitle: Write
navOrder: links
---

# Write

The Relay handbook links release notes to one checklist. It also shows how the team measures build time.

## Connect notes

- [[write/links|Link to a note or heading]]
- [[write/reuse|Reuse a section]]
- [[write/callouts|Add a warning or a checklist]]
- [[write/properties|Add properties and tags]]

## Explain a result

- [[write/attachments|Attach a file or image]]
- [[write/equations|Write an equation]]
- [[write/diagrams|Draw a diagram]]
- [[write/worksheets|Include an R worksheet]]

## Highlight code

Write the language after the opening backticks. For example, use `http` to show the request for a build report.

```http
GET /builds/latest HTTP/1.1
Host: relay.example
```

Twiki loads [Shiki’s supported languages](https://shiki.style/languages) as it builds your notes.
Use `cuda` for CUDA C++, `fortran` for free-form Fortran and `f77` for fixed-form Fortran.
Use `text` to keep a block plain. An unknown label keeps the code readable and produces a build warning.

Select **View Markdown** on a guide to see the source of each example.
