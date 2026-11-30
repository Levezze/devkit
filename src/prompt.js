import inquirer from 'inquirer';
import chalk from 'chalk';

// Every installer prompt goes through ask(). With no terminal on stdin (CI, a piped run, an
// agent shell) inquirer cannot read an answer and throws, which aborted the install halfway.
// Instead the prompt takes `fallback`, its default or skip value, and prints one line saying so.
export async function ask(question, fallback, fallbackLabel) {
  if (process.stdin.isTTY !== true) {
    console.log(chalk.gray(`  No terminal: "${question.message}" → ${fallbackLabel}`));
    return fallback;
  }
  const { value } = await inquirer.prompt([{ ...question, name: 'value' }]);
  return value;
}
