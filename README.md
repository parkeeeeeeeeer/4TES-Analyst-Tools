# 4 TES Analyst Tool Portal — Navigation Notes

### Running the Portal

Start the portal using the local Python server:

```bash
python launch_portal.py
```

Then open the portal in your browser (Microsoft Edge):

`http://127.0.0.1:8000/`

### Automatic Navigation and Home Page Updates

The local server automatically injects the shared portal navigation bar into every HTML page it serves.

It also maintains a recursive list of HTML pages within the portal directory. As a result:

- Any new `.html` file added anywhere within the portal directory is automatically added to the Home page and portal navigation menu.
- No manual navigation updates are required.
- Refresh the portal in your browser to see newly added pages.

**Important:** Do not place new tool pages inside the `assets/` directory.

### Navigation Features

- **Root-relative links:** Navigation links work from both the portal homepage and nested tool directories.
- **Automatic header positioning:** The navigation bar measures its own height and automatically adjusts native sticky tool headers to sit below it.
- **Overlap prevention:** This prevents the navigation bar from overlapping tool headers, including the header previously affected in the DOE Statistical Sizing Engine.

---

### Adding a New Tool

When creating a new tool, keep the HTML, CSS, and JavaScript separate.

Follow this directory structure:

| File Type | Location |
|---|---|
| HTML | Portal directory or appropriate tool subdirectory |
| CSS (Styling) | `src/css/` |
| JavaScript (Scripts) | `src/js/` |

**Steps:**

1. Create a new `.html` file for your tool in the appropriate directory. Do not place it in `assets/`.
2. Move all CSS styling into a separate stylesheet within `src/css/`.
3. Move all JavaScript functionality into a separate script file within `src/js/`.
4. Link the CSS stylesheet and JavaScript file from your HTML document.
5. Run the local server and refresh the portal.

**Automatic Integration:** Once the new HTML file is added, it will automatically appear on the Home page and in the portal navigation menu. No additional configuration is necessary.