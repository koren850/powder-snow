# Compared with claude.ai

The `claude-style` preset recreates the holiday snow on claude.ai, designed by Anthropic. Unofficial, not affiliated
with or endorsed by Anthropic.

It was matched by watching the public page and measuring its pixels, not by using its code, so it is close and not
identical. The measurements are in [claude-style-behaviour.md](claude-style-behaviour.md) (23 December 2026). The
numbers for powder-snow below come from running its simulation with a box of the same width.

## What is close

|                                                                           | claude.ai                | powder-snow                    |
| ------------------------------------------------------------------------- | ------------------------ | ------------------------------ |
| Flakes per million px²                                                    | about 130                | 130                            |
| Snow on the box after 27 s                                                | 5 to 6 px                | 5 to 6 px                      |
| after 48 s                                                                | 11 to 14 px              | 12 to 14 px                    |
| after 91 s                                                                | 18 to 26 px              | 22 to 26 px                    |
| after about 6.5 minutes                                                   | 37 to 57 px              | 41 to 57 px                    |
| after about 21 minutes                                                    | 54 to 87 px              | 47 to 76 px                    |
| Swells along the top of the box                                           | two or three             | two or three                   |
| Ground starts to gather                                                   | between 5 and 10 minutes | first pixel at about 8 minutes |
| Ball of 28 px after the pointer jumps: way left after 42, 75, 108, 176 ms | 59, 30, 13, 1 %          | 63, 33, 16, 3 %                |
| The same, ball of 40 px                                                   | 71, 46, 26, 6 %          | 74, 48, 28, 9 %                |
| 28 px ball dropped about 150 px                                           | breaks                   | breaks                         |
| 40 px ball let go 40 px up                                                | survives                 | survives                       |
| Most balls, tallest stack                                                 | 12, 3                    | 12, 3                          |

## Known differences

- **A long push leaves a taller heap.** A 100 px pass through 24 px of snow builds a heap about 43 px high (39 px on
  claude.ai); a 280 px pass builds one about 54 px high. Beyond that the pointer can carry no more, and some of the snow
  stays behind it in the track. How claude.ai's snow behaves on so long a push was not measured.
- **The ends of a pile** hang over the corners as a soft lip that ends in a small rounded point.
- **Buried balls.** Snow that rises above a ball runs over it and buries it. On claude.ai this was not measured.
- **A broken ball** comes apart into lumps up to 10 px across and crumbs, with a faint puff of powder. On claude.ai it
  breaks into crumbs; whether it also leaves lumps or a puff was not measured. Nor was the heap: ours is about
  one and a half times what was seen of the ball, and its lumps lie a few seconds before they slump.
- **Shading** on lying snow has folds that look more regular. powder-snow also lights the flanks of heaps and furrows
  from the upper left and darkens what lies close under a ball; nothing of the kind was measured on claude.ai.
- **A ball held in deep snow** goes where the hand is, ploughs a furrow and pushes a bank before it. Let go on the move,
  it ploughs on into that bank and stays there. How claude.ai's ball does either was not measured.
- **A pushed snowman** leans away and comes back, and topples in one piece when it is swiped or hit by a fast enough
  snowball. Picked up by its head it swings and hangs straight. A ball set down askew stays askew if it can balance,
  and one put on top of a full stack rolls off. On claude.ai none of this was measured, only that a stack stands
  upright.
- **A scarf.** powder-snow gives snowmen a scarf. What claude.ai puts on a snowman of three balls was not measured.
- **Largest ball.** powder-snow stops a ball at 64 px across. No limit was measured on claude.ai.
- **The air.** In still air our flakes meander by a few px together with their neighbours, a passing pointer stirs them,
  and the smallest fall behind elements and come out below. On claude.ai only their number, size and speed were measured.
- **Light pages.** Falling flakes have a thin blue-grey ring, so that they show on white. The light theme of claude.ai was not measured, so
  powder-snow's light colours are its own.

## Not compared

The speed at which a ball breaks, how far a thrown ball rolls, how far crumbs fly, how long a still press takes to make a ball, and how the two
feel side by side on a touch screen.

The other presets, the settings and the events have no counterpart on claude.ai.
