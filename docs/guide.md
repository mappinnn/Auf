# User guide

- [Connecting](#connecting)
- [Cube commands](#cube-commands)
- [Timer](#timer)
- [Training](#training)
- [Guest mode](#guest-mode)
- [Backups](#backups)

## Connecting

1. Close the GAN app on your phone. The cube only accepts one connection.
2. Turn any side to wake up the cube.
3. Click **Connect cube** and select it from the list.

The header shows the battery level of the cube. It turns red at 20% or less.

If the colours on the screen don't match your cube, solve the cube and click **Mark as solved** in the settings.

### Bluetooth address

GAN cubes encrypt their data with their Bluetooth address, and Chrome doesn't show this address to web pages. On macOS
the app reads it from the system. If that doesn't work, or on another system, there are two ways:

- Enter the address yourself. The app asks for it and saves it for the next time.
- Enable `chrome://flags/#enable-experimental-web-platform-features` and restart Chrome. The app can then read the
  address from the cube.

## Cube commands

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

If you train on your cube and the top layer still has to be lined up, the app counts this turn as part of the case.

### How you hold the cube

The cube only tells the app which colour was turned. The app always counts yellow as the top and green as the front if
your cross is white. Hold the cube like this when you start a case and when you use a command. If an algorithm ends with
the cube turned, turn it back first. In a guided solve, hold the cube as shown.

If your algorithm needs another angle, turn the top first or turn the whole cube, just like in a solve. If you forget it,
the app tells you.

If you turn the cube around a lot, switch this off in the settings. The app then uses the motion sensor and your turns to
work out how you hold it, which can go wrong now and then. Before your first turns it can't know, so until then, a full
turn of any side shows the algorithm.

## Timer

The app shows a random scramble and follows your turns. If you make a wrong turn, it shows the turns to get back. The
time starts with your first turn and stops when the cube is solved. Press Esc to cancel a solve.

Click on a solve to see its steps, the longest pauses and a replay. In the statistics, you can also click on your best
time.

On the **Goal** page you choose a time you want to reach. Your best solve counts, not your average.

## Training

### Algorithms

Select single cases or a whole set. There are two ways to train:

- **On my cube:** the app shows turns that set up the case on your cube.
- **On screen only:** the case is only shown on the screen. You turn your cube as if it looked the same, so you don't
  have to set anything up.

The time runs from your first to your last turn.

### Reviews

Cases you know come back after longer and longer breaks. On the **Review** page, tick a whole set, or click on the
number next to it to choose single cases. You can also select cases on the **Train** page and click **Add to reviews**.

If you remove a case and add it again later, it continues where it was.

### Cross

There are five levels, from crosses with 2 or 3 turns up to 8 turns. After each cross, the app compares your solution
with the shortest one. You can also train with closed eyes. In this mode, L4 ends the try.

### Guided solve

You solve the whole cube without a timer, and the app helps with every step. L4 shows the next hint and D4 goes back to
the start of the step.

### Tactics

Tactics are short puzzles. You have to reach a goal in a given number of turns, for example make a pair in 3 turns.
There are five puzzles a day. Your rating decides how hard they are, and only the first try changes it. Press R on the
keyboard to start a puzzle again.

## Guest mode

If someone else wants to use your cube, click the person icon in the header first. Their solves are not added to your
statistics. Click **Back to me** when they are done.

## Backups

The browser stores your data for `http://localhost:5210`. If you use another port, the app starts empty.

On every day you use the app, it writes a backup to the `backups` folder and keeps the last 30 days. In the settings you
can choose a second folder, for example on an external drive.

**Restore backup** in the settings adds everything that is missing, also solves that you have deleted since then. If a
review card is in both, the one with more reviews is kept. Nothing gets deleted.
