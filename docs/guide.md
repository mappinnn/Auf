# User guide

- [Connecting](#connecting)
- [Pages](#pages)
- [Cube commands](#cube-commands)
- [Timer](#timer)
- [Training](#training)
- [Reviews](#reviews)
- [Games](#games)
- [Progress](#progress)
- [Guest mode](#guest-mode)
- [Backups](#backups)

## Connecting

1. Close the app of your cube on your phone. The cube only accepts one connection.
2. Turn any side to wake up the cube.
3. Click **Connect cube** and select it from the list.

The header shows the name of the cube and its battery level, which turns red at 20% or less. On a phone, only the
battery is shown. Click on it for everything about the cube:

- **Reset view** if the 3D cube is held in another way than yours.
- **Mark as solved** if the colours on the screen don't match your cube. Solve the cube first.
- **Guest mode** lets someone else solve without affecting your results, see [below](#guest-mode).
- **Disconnect** ends the connection.

### Other brands

Auf is made for cubes from GAN. MoYu, QiYi, GoCube, Rubik's Connected and Giiker are experimental, see the
[README](../README.md#compatibility) for the names. Some of them can't do everything:

- Without a motion sensor, the cube on the screen doesn't follow your hands, and Auf can't tell how you hold the cube.
- GoCube, Rubik's Connected and Giiker have no clock. Auf then uses the time at which a turn arrives, so a solve can be a
  few hundredths of a second off.
- Auf can't tell MoYu (`WCU_…`) and QiYi cubes that they are solved. After **Mark as solved**, it remembers the
  difference in this browser.

### Bluetooth address

Auf needs the Bluetooth address of cubes from GAN, MoYu and QiYi, and Chrome doesn't show it to web pages. On macOS the
app reads it from the system. If that doesn't work, or on another system, there are two ways:

- Enter the address yourself. The app asks for it and saves it for the next time.
- Enable `chrome://flags/#enable-experimental-web-platform-features` and restart Chrome. The app can then read the
  address from the cube.

## Pages

The app has five sections. In a narrow window or on a phone, they are at the bottom.

| Section | Content |
| --- | --- |
| **Timer** | Scramble, clock and your last solves |
| **Train** | Algorithms, last layer, cross, guided solve and puzzles |
| **Review** | The cases for today, and which ones are in your reviews |
| **Games** | Turn Tide, Scramble Tunnel and Case Rush |
| **Progress** | Your goal and the statistics of your solves and algorithms |

Auf is light or dark like the rest of your computer. To choose one yourself, go to **Appearance** in the settings, under
**Solving**.

If red, green and orange look alike to you, switch on **Colour blind mode** in the settings, under **Cube**. The cube and
all pictures of it then get colours that are easier to tell apart.

You can leave a training or a review at any time. A dot next to **Train** shows that a training is waiting, and a click
on it takes you back. The back button of the browser works everywhere.

## Cube commands

A turn is written as a letter: R is the right side, L the left, U the top, D the bottom, F the front and B the back. R
turns it clockwise, R' anticlockwise and R2 twice, seen from the outside. As long as you're new, the app also says it in
words below the turns.

In training, you can use the cube instead of the buttons. L4 means four quarter turns of the left side, U2 means two
quarter turns of the top. The direction doesn't matter.

### During a case

| Turn | Key | Action |
| --- | --- | --- |
| L4 | Space | Show the algorithm |
| D4 | Space, if the algorithm is visible | Start again |
| R4 | N | Skip the case |

### After a case

| Turn | Key | Action |
| --- | --- | --- |
| U2 | Space or N | Next case |
| D2 | R | Repeat the case (training) |
| D2, L2, F2, R2 | 1, 2, 3, 4 | Rate it Again, Hard, Good or Easy (review) |
| B4 | | End the training or review |

After a cross or a puzzle, L2 plays the shortest solution.

If you train on your cube and the top layer still has to be lined up, the app doesn't take this turn for a command. It
isn't part of the time either.

### How you hold the cube

Wherever something starts with a certain hold, the app tells you which colour goes on top and which one in front. With
a motion sensor in your cube, the cube on the screen glows green as soon as you hold it right: now you can start.

Before your first turns, the app can't always tell which colour is in front. Then the cube glows as soon as the right
colour is on top. If the cube on the screen shows something else than your hands, hold it as the app says and click
**Reset view** in the menu of the cube.

The cube only tells the app which colour was turned. The app always counts yellow as the top and green as the front if
your cross is white. Hold the cube like this when you start a case and when you use a command. If an algorithm ends with
the cube turned, turn it back first. In a guided solve and in the games, hold the cube as shown.

If your algorithm needs another angle, turn the top first or turn the whole cube, just like in a solve. If you forget
it, the app tells you.

If you turn the cube around a lot, switch this off in the settings. The app then uses the motion sensor and your turns
to work out how you hold it, which can go wrong now and then. Before your first turns it can't know, so until then, a
full turn of any side shows the algorithm.

## Timer

The app shows a random scramble and follows your turns. If you make a wrong turn, it shows the turns to get back. After
the scramble, you see how long it took and what your best is. Next to the timer are your best time, your average of 5,
the average of today and your last ten solves.

You then have 15 seconds to look at the cube. If you take longer, 2 seconds are added to your time (+2), and after 17
seconds the solve doesn't count (DNF, did not finish). In your first five solves, looking longer costs nothing. You can
switch the 15 seconds off with **15-second inspection** in the settings. The time starts with your first turn and stops
when the cube is solved. Press Esc to discard a solve. If you get stuck in one of your first solves, **Finish it step by
step** goes on with the same cube as a [guided solve](#guided-solve).

Every turn counts, even the ones you took back. A half turn counts once.

Click on a solve to open its replay. In **Progress**, you can also click on your best time. Next to the replay, there
are three views:

- **What took time** lists your pauses and extra turns, the longest first. Extra turns are a wrong turn in the cross, or
  a part where you needed a lot more turns than necessary. Click on one to go there. The app can then show you a shorter
  solution. Pauses count from one second on, and from less in a solve under 30 seconds: from 0.3 seconds in a solve of
  10.
- **Steps** shows how long each step took, with the cases of the last layer and the scramble.
- **Every turn** lists the whole solve. In the cross, a green line means that the turn brought you closer. A red turn
  with a question mark led away from it.

For the cross and the first two layers, the app looks for the shortest solution. For the last layer, it compares your turns
with the algorithm of the case.

If you delete a solve by mistake, click **Undo** or press Cmd+Z (Ctrl+Z on Windows and Linux) as long as the note is
visible. This works everywhere in the app.

## Training

### Algorithms

Click on **Train all** for a whole set, or click on **Pick cases** and tick single ones to train only them. The button at
the top right decides how the cases appear:

- **On my cube:** the app shows turns that set up the case on your cube.
- **On screen only:** the case is only shown on the screen. You turn your cube as if it looked the same, so you don't
  have to set anything up.

The time runs from your first to your last turn. With **Show algorithms** you see the algorithm right away, and these
attempts don't count as solved from memory. With **Any angle** the top layer is turned at random, like in a solve. In F2L,
the last layer is grey on the screen, so you see the pair at once.

Click on a case to open its window. It shows your times, and you can choose another algorithm there or add your own.

### Last layer

You get an OLL and then the PLL on the same cube. Afterwards the app shows the time for the whole last layer and for each
case in it. The report at the end lists all your last layers. Click on one to see its cases.

### Learning an algorithm in parts

Long algorithms are easier to learn in parts. Click on **Pick cases**, tick some and choose **Learn in parts** under
**More**, or use the same button in the window of a case.

1. The app shows the first few turns. Turn along.
2. Then the turns are hidden, and you do them from memory. Every correct turn shows up. If you hesitate after a wrong
   turn, the app helps.
3. After two correct tries in a row, U2 adds the next part. You always start from the beginning, so the parts grow
   together.
4. The whole algorithm needs three correct tries. Then U2 goes to the next case. After the last one, the training of
   these cases starts.

L4 shows the turns again, D4 starts the try again and R4 goes to the next part right away. None of this counts in
your statistics.

### Cross

There are five levels, from crosses with 2 or 3 turns up to 8 turns. After each cross, the app compares your solution
with the shortest one. You can also train with closed eyes. If you get lost, L4 ends the try. Before your first turn, L4
shows the solution.

### Guided solve

You solve the whole cube without a timer, and the app helps with every step. L4 or Space shows the next hint. D4 or R
goes back to the start of the step.

### Puzzles

You have to reach a goal in a given number of turns, for example make a pair in 3 turns. Five puzzles make a day, and
you can do more. Your rating decides how hard they are, and only the first try changes it. D4 or R starts a puzzle again.

## Reviews

Cases you know come back after longer and longer breaks. In **Cases in your reviews**, tick a whole set, or click on the
number next to it to choose single cases. You can also click on **Pick cases** under **Train**, **Algorithms**, tick some
and choose **Add to your reviews** under **More**.

**New cases per day** decides how many cases you see for the first time each day. They come after the ones you have to
repeat. If you remove a case and add it again later, it continues where it was.

Your solves count too. If a case takes you at least 5 seconds longer in a solve than usual in training, it comes back
the next day. In solves under 30 seconds, less is enough: 1.5 seconds in a solve of 10.

## Games

There are three games. **Scramble Tunnel** and **Case Rush** take 60 seconds, and good streaks give you more time. The
better you get, the further you fly through the tunnel, and it changes on the way: it becomes a checkerboard, a
Pyraminx, a Megaminx and more. **Turn Tide** has no time limit: it gets faster and faster, and you collect points
for as long as you can stay in.

**Scramble Tunnel** is a game for faster scrambles. The app shows one turn after the other, and you do as many as you
can. Hold the cube with white on top and green in front. Your first turn starts the clock.

- The next four turns are always visible, so you can read ahead.
- Every 9 correct turns in a row give you one more second. The longer your streak, the faster you fly.
- If you make a wrong turn, you have to turn it back first, and your streak starts again. After three
  wrong turns, you get new ones instead.
- Turns that take you long come up more often in the next round.

**Case Rush** is a game for F2L, OLL and PLL. The app shows one case after the other, and you solve as many as you can.
Choose the cases, and for the last layer also 2-look or full. Your cube doesn't have to match the screen: hold it with
yellow on top and green in front for every case and turn as if it looked the same. On the start screen, F2 goes to the
next choice of cases and U2 starts the countdown.

- Every 3 cases in a row without help give you 3 more seconds.
- Cases come up from any angle, like in a solve. You don't have to line up the top at the end.
- In F2L, the first two layers are solved except for one pair, which goes to the front right. The case is done as soon
  as the pair is in. The last layer is grey, because it doesn't matter.
- If your algorithm didn't solve the case, stop for a moment. The app shows the case again, and your streak starts
  again. A pair never starts over by itself, because it may take you several steps. If something else has come apart, the
  app tells you.
- L4 shows the algorithm, but then the case doesn't count. If you're already far from its start, it goes back there. R4
  skips it and D4 starts it again.
- Cases that take you long or that you skipped come up more often.
- If you are in the middle of a case when the time is up, you have 5 more seconds to finish it, unless you have looked
  at the algorithm.
- After a round, F2 opens its details: how long you took to find and to turn each case, what wrong tries and skipped
  cases cost you, and which cases were the slowest. For earlier rounds, click your best round or a point in the chart.

**Turn Tide** is a game with music. Your cube hops along a path, one hop per beat, and every coloured tile is a turn.
Hold the cube with white on top and green in front. U2 starts the run.

- Turn at the moment the cube lands on the tile. A white frame closes around the tile, and it is closed exactly then.
  The arrows on the cube show the layer and the direction.
- The points depend on your timing: a perfect turn gives you 150, a good one 50. What a turn has brought shows up above
  the cube. A cube that is solved at the end of the last layer is worth 1,000 more.
- After 10, 25, 50 and 100 right turns in a row, your combo goes up to ×2, ×3, ×4 and ×5, and every turn counts that
  many times. The new number lies on the water next to the path, or on the next island if your screen is tall. A mistake
  takes you back to ×1.
- Tiles without a letter and islands have the colour of the sea, so there is nothing to turn. After an island, the white
  frame needs three beats to close, so you see the first turn coming.
- Four kinds of tiles are special:
  - **Double**: a half turn lies on a double tile. Do it in one go, either way: it counts as long as the beat falls into
    the movement or close to it. After it, the cube jumps over a beat, so your hand has time to get back.
  - **Trigger**: three or four turns on a ribbon, such as R U R'. They come twice as fast as the beat. If all of
    them are right, they count twice.
  - **Blind**: the tile turns over and shows a question mark shortly before you land. Remember its letter. The arrows on
    the cube don't help here. It counts twice.
  - **Extra life**: 15 right turns in a row make up for a mistake. It floats above the tile where that
    happens. Another mistake puts it further away.
- The path leads through a real solve, with an island after each part: the cross, the four pairs and the last layer.
  Then the path mixes the cube, and the next solve starts on another sea with another song.
- Every solve is another tide. The first one has a few special tiles in every part. In the blind tide, more than a
  quarter of the letters go dark. The rip tide is full of triggers, and the spring tide has everything at once. After
  that, it goes on with the blind tide, but faster.
- For about three and a half minutes, the music and the path get faster, and the beat has to be hit a little better.
- You have nine lives. A turn that is wrong, missing or far off the beat costs one. The run is over when none is left.
- Your turns play the song. Every tile has its own hit of the drums and its own note, and a trigger has a figure of its
  own. The rest of the band stays in the background and only comes forward when there is nothing to turn.
- There are seven songs: a western, a haunted house, the last fight of an old video game, a walk across a frozen lake,
  a wedding of foxes in the rain, two people at a night train, and a computer that is still on at four in the morning.
  Every solve has another one than the solve before. The button with the name of the song plays the next one. It shows
  which one is coming up, and the change comes with the next bar.
- The tune only plays as long as your turns are right. After a mistake it stops until your next right turn.
- After a wrong turn, the path starts with the turn that puts it right.
- The bar in the corner shows whether your turns are early or late. The app learns how long your cube and your
  loudspeakers take, so there is nothing to set up.
- The space bar pauses, and so does switching to another tab. U2 goes on. **End** stops the run, shows its result and
  saves it.
- Your best run is the one with the most points. Older runs, from before there were points, only have a time.
  They are still saved, but they don't count for your best run.

Scramble Tunnel and Case Rush have four songs of their own. They last as long as a round and get faster until the last
hit falls on the end of it, even if you win extra time. To play without music, click "Music on" in the game or use the
switch on its page.

After a round, U2 starts the next one and B4 ends the game. In Scramble Tunnel, F2 opens the timer so that you can solve
the mixed cube. Turn Tide offers that too if the run ended before the cross was done. Commands work as soon as your
hands have been still for a moment, so your last turns can't start anything. If you leave the page or the cube
disconnects during a round, the round isn't saved.

## Progress

- **Goal:** choose a time you want to reach, from 3 minutes down to 3 seconds. Your best solve counts, not your average.
  The page shows how far you are and what to do next. For a goal of 15 seconds or less, it asks for full OLL and PLL
  instead of 2-look.
- **Solves:** your best time, your averages of 5 and 12, and one chart. Click on a number above it, such as **Cross**, to
  see how it has changed. **All solves** lists every solve. **Extended stats** (on a phone **Extended**) adds everything
  else: averages of up to 1000 solves, where your time goes, how much of it you pause, and **Last layer cases**, which
  shows your slowest cases.
- **Algorithms:** the same for your trainings, with a list of every algorithm and of every session.

## Sounds

The app plays a short sound at these moments, so you don't have to look at the screen:

- **Timer**: a new best time
- **Training and reviews**: a case is solved, or the whole last layer
- **Cross with closed eyes**: the cross is solved or not
- **Games**: the countdown and the start in Case Rush, every mistake, and the end of a round without music
- **Cube**: it disconnects by itself

You can turn them off with **Play sounds** in the settings. The cross with closed eyes keeps its two sounds, because you
can't see there whether it worked.

## Guest mode

If someone else wants to use your cube, click on the name of the cube in the header and then on **Guest mode**. Their
solves are not added to your results. Click **End guest mode** when they are done.

## Help

To ask a question, suggest something or report a problem, open **Settings**, **Help** and **Contact us**. Enter your email
address if you want an answer.

## Backups

The browser stores your data for `http://localhost:5210`. If you use another port, the app starts empty.

On every day you use the app, it saves a backup to the `backups` folder and keeps the last 30 days. In the settings you
can choose a second folder, for example on an external drive. If backups fail or a folder can't be reached for a while,
a note at the top of the app tells you. If the app starts empty and finds a backup, it offers to restore it.

**Restore backup** in the settings adds everything that is missing, also solves that you have deleted since then. If a
review card is in both, the one with more reviews is kept. Nothing gets deleted.
