const { Builder, By, until } = require('selenium-webdriver');
require('chromedriver');
const chrome = require('selenium-webdriver/chrome');

// HEADLESS=1 runs Chrome without a window (used by the showcase launcher).
const chromeOptions = new chrome.Options();
if (process.env.HEADLESS) chromeOptions.addArguments('--headless=new', '--window-size=1280,900');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

(async function fullSignupTests() {
  const driver = await new Builder().forBrowser('chrome').setChromeOptions(chromeOptions).build();

  const baseUrl = `${BASE_URL}/signup`;

  async function logResult(testName, passed, error = '') {
    if (passed) {
      console.log(`✅ ${testName} - Passed`);
    } else {
      console.error(`❌ ${testName} - Failed: ${error}`);
      process.exitCode = 1;
    }
  }

  async function fillForm(name, email, password, confirmPassword) {
    await driver.findElement(By.css('input[placeholder="Name"]')).clear();
    await driver.findElement(By.css('input[placeholder="Name"]')).sendKeys(name);
    await driver.findElement(By.css('input[placeholder="Email"]')).clear();
    await driver.findElement(By.css('input[placeholder="Email"]')).sendKeys(email);
    await driver.findElement(By.css('input[placeholder="Password"]')).clear();
    await driver.findElement(By.css('input[placeholder="Password"]')).sendKeys(password);
    await driver.findElement(By.css('input[placeholder="Confirm Password"]')).clear();
    await driver.findElement(By.css('input[placeholder="Confirm Password"]')).sendKeys(confirmPassword);
  }

  async function clickSignup() {
    await driver.findElement(By.xpath("//button[contains(text(), 'Sign Up')]")).click();
    await driver.sleep(500);
  }

  async function goToSignup() {
    await driver.get(baseUrl);
    await driver.sleep(700);
  }

  try {
    // 1. Invalid Email
    await goToSignup();
    await fillForm("Test User", "invalid-email", "Test@1234", "Test@1234");
    await clickSignup();
    const emailError = await driver.findElements(By.xpath("//*[contains(text(), 'valid email')]"));
    await logResult("Invalid Email Format", emailError.length > 0);

    // 2. Weak Password
    await goToSignup();
    await fillForm("Test User", "user1@example.com", "weak", "weak");
    await clickSignup();
    const weakPass = await driver.findElements(By.xpath("//*[contains(text(), 'at least')]"));
    await logResult("Weak Password Check", weakPass.length > 0);

    // 3. Password Mismatch
    await goToSignup();
    await fillForm("Test User", "user2@example.com", "Test@1234", "Mismatch@123");
    await clickSignup();
    const mismatch = await driver.findElements(By.xpath("//*[contains(text(), 'Passwords do not match')]"));
    await logResult("Password Mismatch", mismatch.length > 0);

    // 4. Valid Signup
    await goToSignup();
    const uniqueEmail = `user${Date.now()}@example.com`;
    await fillForm("Valid User", uniqueEmail, "Test@1234", "Test@1234");
    await clickSignup();
    const successMsg = await driver.wait(until.elementLocated(By.xpath("//*[contains(text(), 'Signup successful')]")), 3000);
    await logResult("Valid Signup Test", !!successMsg);

    // 5. Duplicate Email (only if backend checks)
    await goToSignup();
    await fillForm("Duplicate User", uniqueEmail, "Test@1234", "Test@1234");
    await clickSignup();
    const dupError = await driver.wait(until.elementLocated(By.xpath("//*[contains(text(), 'already in use')]")), 3000).catch(() => null);
    await logResult("Duplicate Email Test", !!dupError);

  } catch (err) {
    await logResult("Unexpected Error", false, err.message);
  } finally {
    await driver.quit();
  }
})();
