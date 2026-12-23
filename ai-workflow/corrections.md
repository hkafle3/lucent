# What the candidate corrected

Claude Code wrote the code. The candidate reviewed screenshots of the running app after almost every change, and most of what the app looks like and says came from those reviews. This file lists those corrections, grouped by theme. Each one names the commit that made it, so it can be checked in Git history.

The quotes are the candidate's own words from the session, with typos fixed.

## Simpler answers, with less on screen

The first versions explained too much. The candidate kept cutting until each screen showed one answer and what supports it.

| What the candidate asked | What changed | Commit |
| --- | --- | --- |
| Design principles from websites the candidate picked, then "Keep cutting down extraneous information that isn't necessary. If everything is necessary say so." | Only what the sales lead needs stays at the top, detail opens on request, repeated labels are gone | `d34298c` `2c9a088` `02b66eb` |
| "That check caption is also unnecessary." | The checks line under the answer was removed | `64534f1` |
| "If anything is redundant here remove it." "Make sure to have the least amount of info there so it's not cluttered." | Repeated items cut across the answer page and the report | `8e8e47d` |
| "When the answer is given remove parenthetical information. More information can be shown in the chart. Just give a high level simple overview." | Answers became one short headline, with the detail moved into the chart | `165206d` |
| "The text for the answer should be the same" size everywhere | Every answer is shown at one size | `1bb2438` |
| "Make sure to include the original question. That is very important." | The question asked sits above each answer | `a7c902c` |
| "Remove that divider", "no border", "remove all the rectangular boxes" (several rounds) | Dividers, borders and boxes removed across the app | `e83216f` `138f9e6` `165206d` |

## Charts that answer the question

The candidate's rule was that every chart has to support the answer it sits under.

| What the candidate asked | What changed | Commit |
| --- | --- | --- |
| "For the follow up questions make sure that the graph is relevant to the follow up itself. Visualization is the key to everything." | Follow-ups chart their own breakdown, not the original totals | `f80d411` |
| "Make sure that all relevant graphs and supplying information are related to the query." | Only sales questions get the sales chart. Other questions chart the data their answer rests on | `24a2a56` `23940c4` |
| "Surely there's a way to add a mini toggle to make it more interactive instead of laying out all the information like this." | Interactive chart with figure chips and a measure toggle | `5f5b2ef` |
| Show the August and September figures "when hovering", and keep the bars that grow from the bottom and light up on hover "consistent everywhere" | The figures above the chart follow the bar under the pointer, on every chart | `335746e` |
| Segment analysis as "one long bar with the different colors showing how much of it was taken up" | Segment share bar | `7a6926d` |
| "The user should be able to format the data as they wish. Let's say they like pie charts or they like detail." | Bars, Pie or Table switch on every chart, remembered between visits | `7a6926d` |

## Colour that shows the result at a glance

| What the candidate asked | What changed | Commit |
| --- | --- | --- |
| "Only color the part that is the most impactful... if it fell make it red, if it grew make it green." | Only the key change in the headline is coloured | `c3c75e2` |
| "Each query should appropriately color the important info in the answer." | Every answer colours its key words, not just sales answers | `23940c4` |
| "Growth is green. Decline is red. Default is blue." "You are allowed to color multiple words." | Every key figure is coloured by that rule. Later, the Codex check found one case left grey, which was fixed | `7a6926d` `2fd73aa` |

## Bugs the candidate caught

| What the candidate saw | Fix | Commit |
| --- | --- | --- |
| "It looks just the same? Like nothing is different?" The changes weren't showing in the browser | The browser now checks for newer page files on every load | `91057aa` |
| "Pie is buggy on hover over" | Pie slices stay still on hover | `105d35e` |
| A follow-up looked different on first load than after a reload. "Keep it that way" (the reloaded look) | A follow-up shows its sales chart on first load | `105d35e` |
| "The favicon reverted to original" | New favicon address so browsers drop the cached old icon | `fcb9562` |

## Using it like a real tool

| What the candidate asked | What changed | Commit |
| --- | --- | --- |
| "Only focus on the laptop app because they will not be using this on the phone or tablet." | Work stopped on phone layouts | from then on |
| "The company's own rule is important." Where would a real analyst's data come from? | A Data and rules page, and a note on what a real version would add | `4287a83` `599fe7f` |
| "Have the option to pin investigations and also delete them." | Pin and delete in the sidebar | `e83216f` |
| "Make the sidebar obviously have some contrast" and the selected item "greyed in" | Grey sidebar with a grey selected row | `c3c75e2` |
| A typed headline with a blinking caret, a glowing dot for live runs, a greeting on the new question page, and a loader of eight squares lighting up in a ring | All added, then sped up when the candidate found the typing slow | `2f0ccfa` `45feabb` `a217f09` `593e6d5` `a3467db` |
| Follow-up suggestions that rotate, with Tab to accept | Added, then made faster at the candidate's request | `45feabb` `abf802b` |

## Scope

| What the candidate asked | What changed | Commit |
| --- | --- | --- |
| "Out of curiosity is the monthly report thing necessary for this assignment? It just seems extra." | It was removed | `57762b6` |
| On hearing it carried the brief's optional enhancements: "Is there another way to implement these? If not then restore it. Take care and proceed carefully." | Restored, and restyled to match the rest of the app | `94736f7` `368e185` |
| "Consistency is key" (repeated through the review) | Report, data page and charts share one set of styles | `368e185` `4602719` |

## Checks the candidate asked for

- Work in stages, with a review after each one, set at the start of the project and written into `CLAUDE.md`.
- "Your time accounting is off." The time log was rebuilt from the system clock and commit times (`d6173f3`).
- A testing stage of about 15 live investigations, checked against every rule the candidate had set, left in the app for the candidate to check by hand (`f6dc220`).
- A second agent from another vendor. The candidate gave OpenAI Codex the project folder to audit (see the AI workflow README).
- A line-by-line check of the deck against a slide design guide the candidate chose (`1ade4b8`).
