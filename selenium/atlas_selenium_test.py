from datetime import datetime
import os
from pathlib import Path

from selenium import webdriver
from selenium.common.exceptions import TimeoutException
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


BASE_URL = "http://localhost:5173"
USERNAME = os.environ.get("ATLAS_TEST_USERNAME")
PASSWORD = os.environ.get("ATLAS_TEST_PASSWORD")
SCREENSHOT_DIR = Path(__file__).resolve().parent.parent / "reports" / "selenium"
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)


def save_screenshot(driver, name):
    path = SCREENSHOT_DIR / f"{name}.png"
    driver.save_screenshot(str(path))
    print(f"Captura: {path}")


def wait_click(driver, wait, by, value):
    element = wait.until(EC.element_to_be_clickable((by, value)))
    element.click()
    return element


def run():
    if not USERNAME or not PASSWORD:
        raise RuntimeError("Defina ATLAS_TEST_USERNAME y ATLAS_TEST_PASSWORD para ejecutar Selenium.")

    options = webdriver.ChromeOptions()
    options.add_argument("--start-maximized")
    driver = webdriver.Chrome(options=options)
    wait = WebDriverWait(driver, 15)

    results = []

    try:
        driver.get(f"{BASE_URL}/login")
        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='input-nombre-usuario']")))

        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='input-nombre-usuario']"))).send_keys(USERNAME)
        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='input-password']"))).send_keys(PASSWORD)
        wait_click(driver, wait, By.CSS_SELECTOR, "[data-testid='button-login']")

        wait.until(EC.url_contains("/home"))
        wait.until(EC.visibility_of_element_located((By.XPATH, "//h4[contains(., 'Bienvenido, admin')]")))
        save_screenshot(driver, "AUT-01-login-exitoso")
        results.append(("AUT-01", "Login exitoso", "PASS"))

        wait_click(driver, wait, By.CSS_SELECTOR, "a[href='/clientes']")
        wait.until(EC.visibility_of_element_located((By.XPATH, "//*[contains(text(), 'Gestión de Clientes')]")))

        wait_click(driver, wait, By.XPATH, "//*[@role='tab' and contains(., 'Crear Cliente')]")
        wait.until(EC.visibility_of_element_located((By.ID, "nombre-cliente-create")))

        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        cliente_nombre = f"<img src=x onerror=window.__atlasXss=1> Cliente Selenium {timestamp}"
        wait.until(EC.visibility_of_element_located((By.ID, "nombre-cliente-create"))).send_keys(cliente_nombre)
        wait.until(EC.visibility_of_element_located((By.ID, "correo-cliente-create"))).send_keys(
            f"selenium-{timestamp}@example.com"
        )
        save_screenshot(driver, "AUT-02-formulario-cliente")

        wait_click(driver, wait, By.ID, "crear-cliente-create")
        wait.until(EC.visibility_of_element_located((By.XPATH, f"//*[contains(text(), '{cliente_nombre}')]")))
        save_screenshot(driver, "AUT-02-cliente-creado")
        results.append(("AUT-02", "Crear cliente", "PASS"))

        xss_rendered_as_markup = bool(driver.find_elements(By.CSS_SELECTOR, "img[src='x'][onerror]"))
        xss_executed = driver.execute_script("return window.__atlasXss === 1")
        xss_safe = not xss_rendered_as_markup and not xss_executed
        results.append(("SEC-05", "XSS almacenado inerte en interfaz", "PASS" if xss_safe else "FAIL"))
        print(f"SEC-05 | XSS almacenado inerte en interfaz | {'PASS' if xss_safe else 'FAIL'}")
        if not xss_safe:
            raise AssertionError("El contenido del cliente se ejecutó como HTML/JavaScript.")

        client_row = wait.until(
            EC.presence_of_element_located(
                (By.XPATH, f"//*[self::tr or @role='row'][contains(., '{cliente_nombre}')]")
            )
        )
        client_row.find_element(
            By.CSS_SELECTOR,
            "button[data-testid^='button-cliente-eliminar-']",
        ).click()
        wait_click(driver, wait, By.CSS_SELECTOR, "[data-testid='button-cliente-eliminar-confirmar']")
        wait.until(
            lambda current_driver: not current_driver.find_elements(
                By.XPATH, f"//*[self::tr or @role='row'][contains(., '{cliente_nombre}')]"
            )
        )
        results.append(("AUT-05", "Eliminar cliente de prueba", "PASS"))
        print("AUT-05 | Eliminar cliente de prueba | PASS")

        wait_click(driver, wait, By.CSS_SELECTOR, "[data-testid='button-layout-logout']")
        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='button-login']")))
        save_screenshot(driver, "AUT-03-cerrar-sesion")
        results.append(("AUT-03", "Cerrar sesión", "PASS"))

        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='input-nombre-usuario']"))).send_keys(USERNAME)
        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='input-password']"))).send_keys("contraseña-invalida")
        wait_click(driver, wait, By.CSS_SELECTOR, "[data-testid='button-login']")
        wait.until(EC.visibility_of_element_located((By.XPATH, "//*[contains(text(), 'Credenciales inválidas')]")))
        save_screenshot(driver, "AUT-04-login-invalido")
        results.append(("AUT-04", "Login inválido", "PASS"))

    except TimeoutException as error:
        save_screenshot(driver, "fallo-selenium")
        results.append(("TIMEOUT", "Ejecución Selenium", "FAIL"))
        print(f"Error: no apareció un elemento esperado. {error}")
        raise
    finally:
        print("\nResultado Selenium:")
        for case_id, name, status in results:
            print(f"{case_id} | {name} | {status}")
        driver.quit()


if __name__ == "__main__":
    run()
