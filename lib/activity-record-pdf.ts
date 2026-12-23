export async function downloadRecord(element: HTMLElement, number: string) {
  const [{ toPng }, { jsPDF }] = await Promise.all([
    import("html-to-image"),
    import("jspdf"),
  ]);
  const sheet = element.cloneNode(true) as HTMLElement;
  sheet.classList.add("ar-export");
  sheet.setAttribute("aria-hidden", "true");
  document.body.append(sheet);
  try {
    await document.fonts.ready;
    await Promise.all(
      Array.from(sheet.querySelectorAll("img"), (image) => image.decode()),
    );
    const image = await toPng(sheet, {
      pixelRatio: 2.5,
      backgroundColor: "#fff",
      style: { position: "static" },
    });
    const pdf = new jsPDF({
      format: "a4",
      orientation: "portrait",
      unit: "mm",
      compress: true,
    });
    const ratio = Math.min(210 / sheet.offsetWidth, 297 / sheet.offsetHeight);
    const width = sheet.offsetWidth * ratio;
    pdf.setProperties({ title: "GyanHub Customer Activity Record " + number });
    pdf.addImage(
      image,
      "PNG",
      (210 - width) / 2,
      0,
      width,
      sheet.offsetHeight * ratio,
    );
    pdf.save("GyanHub-Activity-Record-" + number + ".pdf");
  } finally {
    sheet.remove();
  }
}
