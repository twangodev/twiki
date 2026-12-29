---
title: Include an R worksheet
logo: notebook-pen
---

# Include an R worksheet

Use R Markdown when readers need to change the inputs to a calculation.
The Relay worksheet calculates the [[write/equations|mean build time]] in seconds.

```r
mean(c(4, 6, 8))
```

1. In the **Write** sidebar, open **Build times (R worksheet)**.
2. Select **Interactive**.
3. Select **Run all**. The browser downloads R on the first run. The result is `6`.
4. Change `8` to `11`.
5. Select **Run chunk**. The result is now `7`.

Your edits last until you leave the view. Select **Source** to see the original file.

## Add your own worksheet

Save the file as `write/build-times.Rmd` in the vault.
Put the R code in a fenced code block. Add `{r}` after the three opening backticks.
Keep CSV files beside the worksheet so the browser can load them.

For a **Read** preview, install R, knitr, and the required packages on the build machine.
Review the worksheet before you build. The renderer runs its code.
