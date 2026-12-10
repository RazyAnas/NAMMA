# Round 3 log (final at IIT Bombay, 16–17 Dec 2026)

One place for what is done, what is proven and how, and what is not done. Branch `round3/finale`, cut from `main` on 10 Dec.
The agreed plan is in the section "Plan" below. Update this file with every piece of work; nothing counts as done without a
line under "Proof".

## Plan (agreed 10 Dec, after three independent reviews)

**Must**
| # | Item | Status |
|---|---|---|
| 1 | Hall-scale Day 1: `venue` preset from a timed rehearsal, preview twin within 30 min, second capture as insurance | not started (needs rehearsal 1 video from the team) |
| 2 | Routes that respect tiers; step-free; nearest exit | not started |
| 3a | Collision you can trust (seen means solid) + walk test | **code done and tested; live trial pending** |
| 3 | First picture on a phone in under 3 s (streamed format, coarse level first) | not started |
| 4 | AR the judge walks: two-tap lock, redone guidance screen | in progress in its own session (branch from `round3/finale`) |
| 5 | Accuracy sheet against a tape measure; measure tool; one-tape scale | not started |
| 6 | Build log on the tour; licence and credits file | not started |
| 7 | Pitch rehearsed five times; backup video on Day 1 | team |

**Should, only when the Musts are green:** 8 camera positioning as an upgrade to the two taps · 9 event mode with pay/book
links · 10 several videos, one venue · 11 assistant sees beyond the current view, pins with proof · 12 presence as dots.

**Cut:** AR avatars and voice call, see-through walls, screen-off mode, 8th Wall, closure sync, map-format export, extra
languages, build-time place suggestions, capture-app changes, `quality` preset on Day 1, new trainers or repair models,
anything from Niantic's binaries.

**Waiting on the team:** three questions to the organisers (is the Day 2 pitch inside the venue; one floor or more; Day 1
time limit) · rehearsal 1 video of the largest stepped room available · the other Kaggle accounts' tokens as GitHub secrets.

## Done

### 10 Dec: branch and baseline
- `round3/finale` created from GitHub `main` (cb40425) and pushed. Local repo was 940 commits behind; `main` on
  `RazyAnas/NAMMA` and `SuryanshSinha2801/NAMMA` are the same commit, so there was nothing to merge.
- **Proof:** `pytest tests/v3`: 136 passed, 5 skipped on the fresh branch.

### 10 Dec: item 3a, collision (owner: "invisible boundaries when in real life there is nothing there to stop me")
**What was measured first, on the live switch-room tour's own files** (`20261127-1605`, collision.glb 150,072 faces):
| Finding | Number |
|---|---|
| Plan wall boxes stand in front of the real wall surface in the mesh | east wall 12 cm, inner wall 16 cm |
| Walker's body radius in the page | 0.35 m (raised from 0.2 on 27 Nov) |
| So a visitor was stopped this far from a wall they could see | about 0.5 m |
| Loose pieces of mesh in the air | 189 pieces, 58 at body height, 144 small and hanging (1,340 faces) |
| Open sides of this tour's plan | 0 (so that cause does not apply to this tour; it does to others) |
| Walk test on the tour as published | filmed walk 48.7 m: 0 blocked; 190 routes between 20 places: 0 blocked, 3 tight spots |

So on this tour nothing was *blocked*; what was wrong is the stand-off from walls and the specks. I first wrote the rule as
"a plan wall is solid only where the mesh has it" and the measurement showed that was backwards: it dropped the south wall,
which the mesh does not have because switch panels stand in front of it, and the walkable floor jumped from 11.8 to 20.2 m²
(through a wall a visitor can see). The rule as built:

- The plan's walls are drawn from the splats, so they are what a visitor sees: they stay solid. Where the room mesh itself
  has the wall, the mesh is the collision and no box is added. A box is kept only where the mesh has a hole 0.4 m or longer.
- Open sides of a plan: no box. A fence at the edge of the room box stops anyone leaving the floor slab.
- A body-sized tunnel along the filmed walk is cut out of mesh and wall boxes (someone walked there).
- Small pieces hanging in the air are removed (under 0.3 m or 0.05 m², lowest point more than 0.25 m above the floor).
- Walker back to 0.25 m, the same as the route grid.
- Walk test (`collide.check`, runs in every tour build, writes `collision_check.json`): a body moved along the filmed walk and
  along the shortest route between every two places; "blocked" and "tight" spots listed. Pass = nothing blocked.

Files: `colab/real_scenes/final/collide.py` (new), `make_tour.py` (`collision()`, `navgrid()`, walker radius),
`tests/v3/test_collide.py` (new, 9 tests), `tests/v3/test_walls.py` (one test updated). `TOUR_COLLISION=plan` gives the old way.

**Proof**
- `pytest tests/v3`: 145 passed, 5 skipped. `node --test tests/browser/poi_e2e.mjs`: 16 passed.
- The live tour's collision file rebuilt by the new rules on the laptop (`collide.rebuild`): walls 8.55 m boxed (mesh
  holes) and 10.8 m left to the mesh; 1,340 speck faces and 73 tunnel faces removed; walkable floor 11.8 → 12.0 m²; walk
  test 0 blocked, 2 tight.

**Not proven**
- Nobody has walked the rebuilt tour yet: a trial copy has to be published and tried by hand, and the owner has to say
  whether the boundaries they felt are gone. The walk test found no blocked spot before the fix either, so it does not
  by itself show the annoyance is fixed.
- The rule that removes "a surface the picture does not show" (render the splat, compare) is not built; it needs a GPU.
- Open sides and the tunnel are proven on synthetic rooms only: the live tour has no open side.
