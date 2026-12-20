// Drive the same campaign buttons as a new player. Tests which require
// automatic checkpoint fixtures explicitly opt into ?direct-play instead.
export async function startNewGame(page, touch = false) {
  for (const name of ['Start Game', 'New Game', 'Start new game']) {
    const button = page.getByRole('button', { name, exact: true });
    if (touch) await button.tap({ timeout: 90000 });
    else await button.click({ timeout: 90000 });
  }
}
