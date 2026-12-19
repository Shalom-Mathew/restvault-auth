const { Builder, By, until } = require('selenium-webdriver');
require('chromedriver');
const chrome = require('selenium-webdriver/chrome');

// HEADLESS=1 runs Chrome without a window (used by the showcase launcher).
const chromeOptions = new chrome.Options();
if (process.env.HEADLESS) chromeOptions.addArguments('--headless=new', '--window-size=1280,900');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const API_URL = process.env.API_URL || 'http://localhost:5000';

(async function signInTests() {
  const driver = await new Builder().forBrowser('chrome').setChromeOptions(chromeOptions).build();

  async function logResult(testName, passed, error = '') {
    if (passed) {
      console.log(`✅ ${testName} - Passed`);
    } else {
      console.error(`❌ ${testName} - Failed: ${error}`);
      process.exitCode = 1;
    }
  }

  async function goToSignIn() {
    await driver.get(`${BASE_URL}/signin`);
    await driver.sleep(500); // slight delay to ensure load
  }

  try {
    // -------- Setup: make sure the test account exists (400 = already there) --------
    const seed = await fetch(`${API_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test User', email: 'testuser@example.com', password: 'Test@1234' }),
    });
    if (![201, 400].includes(seed.status)) throw new Error(`could not seed test user (HTTP ${seed.status})`);

    // -------- Test: Dashboard needs a login --------
    await driver.get(`${BASE_URL}/signin`);
    await driver.executeScript('localStorage.clear()');
    await driver.get(`${BASE_URL}/dashboard`);
    await driver.wait(until.urlContains('/signin'), 5000);
    await logResult("Dashboard Redirects When Logged Out", true);

    // -------- Test: Invalid Email Format --------
    await goToSignIn();
    await driver.findElement(By.css('input[placeholder="Email"]')).sendKeys('invalid-email');
    await driver.findElement(By.css('input[placeholder="Password"]')).sendKeys('Test@1234');
    await driver.findElement(By.xpath("//button[contains(text(), 'Sign In')]")).click();
    await driver.sleep(500);

    const invalidEmail = await driver.findElements(By.xpath("//*[contains(text(), 'valid email')]"));
    await logResult("Invalid Email Format", invalidEmail.length > 0);

    // -------- Test: Wrong Password --------
    await goToSignIn();
    await driver.findElement(By.css('input[placeholder="Email"]')).sendKeys('testuser@example.com');
    await driver.findElement(By.css('input[placeholder="Password"]')).sendKeys('WrongPass123');
    await driver.findElement(By.xpath("//button[contains(text(), 'Sign In')]")).click();
    await driver.sleep(500);

    const loginError = await driver.findElements(By.xpath("//*[contains(text(), 'Invalid credentials')]"));
    await logResult("Wrong Password", loginError.length > 0);

    // -------- Test: Successful Login --------
    await goToSignIn();
    await driver.findElement(By.css('input[placeholder="Email"]')).sendKeys('testuser@example.com');
    await driver.findElement(By.css('input[placeholder="Password"]')).sendKeys('Test@1234');
    await driver.findElement(By.xpath("//button[contains(text(), 'Sign In')]")).click();

    await driver.wait(until.elementLocated(By.xpath("//*[contains(text(), 'Welcome')]")), 5000);
    await driver.wait(until.elementLocated(By.xpath("//p[contains(., 'testuser@example.com')]")), 5000);
    await logResult("Successful Sign In", true);

    // -------- Test: Logout clears the session --------
    await driver.findElement(By.xpath("//button[contains(., 'Logout')]")).click();
    await driver.wait(until.urlContains('/signin'), 5000);
    await driver.get(`${BASE_URL}/dashboard`);
    await driver.wait(until.urlContains('/signin'), 5000);
    await logResult("Logout Ends Session", true);

  } catch (err) {
    await logResult("Unexpected Error", false, err.message);
  } finally {
    await driver.quit();
  }
})();
