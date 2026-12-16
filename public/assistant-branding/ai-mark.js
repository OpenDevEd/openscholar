// The AI mark: open layers round a four-point star, for every feature that uses AI, and its two lettered
// forms: translation (a globe behind a letter tile that flips through the app's scripts) and searching in a
// language (a magnifier with the same tile). The app's AiMark component and the design preview both draw
// from this file and ai-mark.css.
// Every layer is a tapered ribbon on a circle round the centre (64, 64), so any rotation stays true.
// Below 28px a compact drawing takes over: heavier ribbons with round ends and a larger star.

const drawings = {
  full: {
    top: {
      shape: "M19 90C18.2 88.9 15.9 85.7 14.6 83.3C13.4 80.9 12.4 78.4 11.6 75.8C10.8 73.3 10.1 70.6 9.7 67.9C9.3 65.2 9.1 62.4 9.2 59.6C9.2 56.9 9.4 54.1 9.9 51.3C10.4 48.6 11.1 45.8 12 43.2C12.9 40.5 14 37.9 15.3 35.4C16.7 32.9 18.2 30.5 19.9 28.2C21.6 25.9 23.5 23.7 25.6 21.7C27.6 19.8 29.9 17.9 32.3 16.3C34.6 14.6 37.1 13.2 39.7 11.9C42.3 10.7 45 9.6 47.8 8.8C50.6 8 53.4 7.4 56.3 7.1C59.1 6.7 62 6.6 64.9 6.7C67.8 6.8 70.7 7.1 73.5 7.7C76.3 8.2 79.1 9 81.7 10C84.4 11 87 12.3 89.4 13.7C91.9 15.1 94.2 16.7 96.4 18.5C98.6 20.3 100.6 22.2 102.4 24.3C104.3 26.4 105.9 28.7 107.4 31C108.8 33.3 110.1 35.8 111 38.3C111.9 40.9 112.6 44.9 112.9 46.2L112.9 46.2C112.1 45.1 109.9 41.9 108.3 39.8C106.7 37.8 105.1 35.8 103.4 34C101.7 32.2 99.8 30.5 97.9 29C96 27.4 94 26 91.9 24.8C89.8 23.6 87.7 22.5 85.5 21.5C83.3 20.6 81 19.8 78.7 19.2C76.4 18.5 74.1 18.1 71.8 17.8C69.4 17.5 67.1 17.3 64.7 17.3C62.4 17.4 60 17.5 57.7 17.9C55.4 18.2 53.1 18.7 50.9 19.4C48.7 20 46.5 20.9 44.3 21.8C42.2 22.8 40.1 23.9 38.1 25.1C36.2 26.4 34.2 27.8 32.5 29.3C30.7 30.8 28.9 32.5 27.4 34.2C25.8 36 24.3 37.9 23 39.9C21.7 41.9 20.5 44 19.5 46.2C18.4 48.3 17.5 50.6 16.8 53C16.1 55.3 15.5 57.7 15.2 60.1C14.8 62.5 14.6 65 14.5 67.5C14.5 70 14.6 72.6 15 75.1C15.3 77.6 15.8 80.1 16.5 82.6C17.2 85.1 18.6 88.8 19 90Z",
      path: "M23 96A52 52 0 1 1 114.9 53.2",
    },
    mid: {
      shape: "M74.1 26.3C75 26.5 77.6 26.9 79.3 27.4C81.1 27.9 82.8 28.5 84.4 29.3C86.1 30.1 87.7 31 89.2 32C90.7 33 92.2 34.1 93.6 35.3C95 36.6 96.3 37.9 97.5 39.3C98.7 40.8 99.8 42.3 100.8 43.9C101.8 45.5 102.7 47.2 103.5 48.9C104.2 50.7 104.9 52.5 105.4 54.3C105.9 56.1 106.3 58 106.5 59.9C106.8 61.8 106.9 63.8 106.8 65.7C106.8 67.6 106.6 69.6 106.3 71.5C106 73.4 105.5 75.3 105 77.1C104.4 78.9 103.6 80.7 102.8 82.5C102 84.2 101 85.9 99.9 87.5C98.8 89.1 97.6 90.6 96.3 92C95 93.4 93.6 94.7 92.1 95.9C90.6 97.1 89 98.2 87.4 99.1C85.7 100.1 84 100.9 82.3 101.6C80.5 102.3 78.7 102.9 76.9 103.3C75.1 103.7 73.2 104 71.4 104.1C69.6 104.3 67.7 104.3 65.9 104.1C64.1 103.9 61.5 103.1 60.6 102.9L60.6 102.9C61.5 102.7 64.1 102.2 65.8 101.8C67.5 101.4 69.1 101.1 70.7 100.6C72.4 100.1 73.9 99.5 75.4 98.8C76.9 98.1 78.4 97.4 79.8 96.5C81.2 95.7 82.6 94.8 83.8 93.8C85.1 92.8 86.3 91.8 87.5 90.6C88.6 89.5 89.7 88.3 90.7 87.1C91.6 85.9 92.6 84.6 93.4 83.2C94.2 81.9 95 80.5 95.6 79.1C96.3 77.6 96.9 76.2 97.3 74.7C97.8 73.2 98.2 71.6 98.5 70.1C98.8 68.5 99 67 99.1 65.4C99.2 63.8 99.2 62.2 99.1 60.6C99 59.1 98.9 57.5 98.6 55.9C98.3 54.3 97.9 52.8 97.4 51.2C96.9 49.7 96.3 48.2 95.7 46.7C95 45.2 94.2 43.8 93.3 42.4C92.5 41 91.5 39.7 90.4 38.4C89.4 37.1 88.2 35.9 87 34.7C85.8 33.6 84.5 32.5 83.1 31.5C81.8 30.5 80.3 29.6 78.8 28.7C77.3 27.8 74.9 26.7 74.1 26.3Z",
      path: "M68.8 25.3A39 39 0 1 1 55.2 102",
    },
    bottom: {
      shape: "M116 64C116.3 65 117.3 67.8 117.6 69.8C117.9 71.7 117.9 73.7 117.8 75.7C117.8 77.7 117.5 79.7 117.2 81.7C116.8 83.7 116.3 85.7 115.7 87.6C115.1 89.6 114.4 91.5 113.5 93.4C112.7 95.3 111.7 97.1 110.6 98.9C109.5 100.6 108.2 102.3 106.9 104C105.6 105.6 104.2 107.1 102.6 108.6C101.1 110.1 99.5 111.4 97.8 112.7C96.1 114 94.3 115.1 92.5 116.2C90.6 117.2 88.7 118.2 86.8 119C84.8 119.8 82.8 120.5 80.7 121C78.7 121.6 76.6 122 74.5 122.3C72.4 122.6 70.3 122.8 68.2 122.9C66.1 122.9 64 122.8 61.9 122.6C59.8 122.4 57.7 122 55.7 121.6C53.7 121.1 51.7 120.5 49.8 119.8C47.8 119.1 45.9 118.2 44.1 117.3C42.3 116.3 40.6 115.3 38.9 114.1C37.3 113 35.7 111.7 34.2 110.3C32.8 109 31.3 107.6 30.2 106C29 104.4 27.7 101.6 27.2 100.8L27.2 100.8C28.1 101.1 30.9 102.3 32.6 103C34.3 103.7 35.9 104.5 37.6 105.1C39.2 105.8 40.9 106.4 42.5 106.9C44.2 107.4 45.9 107.8 47.5 108.2C49.2 108.5 50.9 108.8 52.5 109C54.2 109.2 55.8 109.3 57.5 109.4C59.1 109.4 60.8 109.4 62.4 109.3C64 109.2 65.6 109.1 67.2 108.9C68.8 108.6 70.4 108.4 71.9 108C73.5 107.7 75 107.2 76.6 106.7C78.1 106.3 79.6 105.7 81 105.1C82.5 104.5 83.9 103.8 85.4 103.1C86.8 102.4 88.2 101.6 89.5 100.7C90.9 99.9 92.2 99 93.5 98C94.7 97 96 96 97.2 94.9C98.4 93.8 99.6 92.7 100.7 91.5C101.8 90.3 102.9 89 103.9 87.7C105 86.4 105.9 85 106.9 83.6C107.8 82.2 108.7 80.7 109.5 79.1C110.3 77.6 111.1 76 111.8 74.4C112.5 72.8 113.1 71.1 113.8 69.4C114.5 67.6 115.6 64.9 116 64Z",
      path: "M115.5 56.8A52 52 0 0 1 22.5 95.3",
    },
    star: "M64 41C68.6 57.1 70.9 59.4 87 64C70.9 68.6 68.6 70.9 64 87C59.4 70.9 57.1 68.6 41 64C57.1 59.4 59.4 57.1 64 41Z",
  },
  compact: {
    top: {
      shape: "M16.3 89.4C15.7 88.2 13.6 84.8 12.6 82.4C11.5 80 10.6 77.5 9.9 75C9.2 72.4 8.7 69.8 8.3 67.1C8 64.4 7.9 61.7 8 59C8 56.3 8.3 53.6 8.8 50.9C9.3 48.2 10 45.5 10.9 42.9C11.8 40.3 12.9 37.8 14.1 35.3C15.4 32.9 16.9 30.5 18.5 28.2C20.2 26 22 23.8 24 21.9C25.9 19.9 28.1 18 30.3 16.4C32.6 14.7 35 13.2 37.5 11.9C39.9 10.6 42.6 9.5 45.2 8.6C47.9 7.7 50.6 7 53.4 6.5C56.2 6 59 5.7 61.8 5.7C64.6 5.6 67.4 5.8 70.2 6.2C72.9 6.6 75.7 7.2 78.4 8C81 8.7 83.6 9.8 86.1 10.9C88.6 12.1 91 13.5 93.3 15.1C95.5 16.6 97.7 18.4 99.7 20.2C101.6 22.1 103.5 24.1 105.1 26.3C106.8 28.4 108.3 30.6 109.5 33C110.7 35.3 112 39.1 112.5 40.3A4 4 0 0 1 105.3 43.8C104.6 43 102.6 40.3 101.1 38.7C99.7 37.1 98.2 35.5 96.5 34.1C94.9 32.7 93.2 31.4 91.5 30.3C89.8 29.1 87.9 28 86.1 27.1C84.2 26.2 82.3 25.4 80.4 24.8C78.4 24.1 76.4 23.6 74.5 23.2C72.5 22.8 70.4 22.5 68.4 22.4C66.4 22.3 64.4 22.3 62.4 22.4C60.4 22.5 58.4 22.8 56.5 23.2C54.5 23.5 52.6 24.1 50.7 24.7C48.8 25.3 46.9 26.1 45.1 27C43.3 27.9 41.6 28.9 39.9 30C38.3 31.1 36.7 32.3 35.2 33.6C33.6 35 32.2 36.4 30.9 38C29.6 39.5 28.3 41.1 27.2 42.8C26.1 44.5 25.1 46.3 24.2 48.2C23.3 50.1 22.5 52 21.9 54C21.3 56 20.8 58 20.4 60.1C20.1 62.2 19.9 64.3 19.8 66.5C19.8 68.6 19.9 70.8 20.1 72.9C20.3 75 20.8 77.2 21.3 79.3C21.8 81.4 23 84.5 23.4 85.6A4 4 0 0 1 16.3 89.4Z",
      path: "M23.5 93.4A50 50 0 1 1 111.6 48.5",
    },
    bottom: {
      shape: "M117.9 67.8C117.9 68.7 118.3 71.5 118.3 73.4C118.4 75.3 118.2 77.2 117.9 79.1C117.7 81 117.3 82.9 116.8 84.7C116.3 86.6 115.7 88.5 115 90.3C114.3 92.1 113.4 93.9 112.5 95.6C111.6 97.4 110.6 99.1 109.4 100.7C108.3 102.3 107.1 103.9 105.8 105.4C104.5 106.9 103 108.3 101.6 109.6C100.1 111 98.5 112.2 96.9 113.4C95.2 114.5 93.5 115.6 91.7 116.6C90 117.5 88.2 118.4 86.3 119.2C84.4 119.9 82.5 120.6 80.6 121.1C78.6 121.6 76.7 122.1 74.7 122.4C72.7 122.7 70.7 122.8 68.7 122.9C66.7 123 64.7 122.9 62.7 122.8C60.7 122.6 58.7 122.3 56.8 121.9C54.9 121.6 52.9 121.1 51.1 120.5C49.2 119.9 47.4 119.1 45.6 118.3C43.8 117.5 42.1 116.6 40.4 115.6C38.8 114.6 37.2 113.5 35.7 112.3C34.2 111.1 32.7 109.9 31.4 108.5C30.1 107.2 28.5 104.9 27.9 104.1A4 4 0 0 1 33.2 98.2C33.9 98.5 36.1 99.6 37.5 100.2C38.9 100.8 40.3 101.4 41.8 102C43.2 102.5 44.6 103 46 103.4C47.4 103.8 48.9 104.1 50.3 104.4C51.7 104.7 53.2 104.9 54.6 105C56 105.2 57.4 105.3 58.9 105.3C60.3 105.3 61.7 105.3 63.1 105.2C64.5 105.1 65.9 105 67.2 104.8C68.6 104.6 70 104.3 71.3 104C72.7 103.7 74 103.3 75.3 102.9C76.6 102.5 77.9 102.1 79.2 101.6C80.4 101 81.7 100.5 82.9 99.9C84.1 99.2 85.4 98.6 86.5 97.9C87.7 97.2 88.9 96.4 90 95.6C91.1 94.8 92.2 93.9 93.3 93C94.3 92.1 95.4 91.1 96.4 90.1C97.4 89.1 98.3 88.1 99.3 87C100.2 85.9 101.1 84.7 101.9 83.5C102.7 82.3 103.5 81.1 104.3 79.8C105 78.5 105.7 77.2 106.4 75.9C107 74.5 107.6 73.1 108.2 71.6C108.8 70.2 109.6 67.9 109.9 67.2A4 4 0 0 1 117.9 67.8Z",
      path: "M113.9 60.5A50 50 0 0 1 25.7 96.1",
    },
    star: "M64 31C70.6 54.1 73.9 57.4 97 64C73.9 70.6 70.6 73.9 64 97C57.4 73.9 54.1 70.6 31 64C54.1 57.4 57.4 54.1 64 31Z",
  },
};

// Translation: six meridians and an equator inside the outline, and the star at the centre.
const globe = {
  full: {
    meridian: "M64 21C65.3 21.1 69.2 21.2 71.7 21.7C74.3 22.1 77 22.7 79.5 23.6C82.1 24.4 84.6 25.5 87 26.8C89.4 28 91.7 29.5 93.9 31.1C96 32.7 98.1 34.5 99.9 36.4C101.7 38.3 103.4 40.3 104.8 42.5C106.2 44.7 107.5 47 108.5 49.3C109.5 51.6 110.2 54.1 110.7 56.5C111.2 59 111.5 61.5 111.5 64C111.5 66.5 111.2 69 110.7 71.5C110.2 73.9 109.5 76.4 108.5 78.7C107.5 81 106.2 83.3 104.8 85.5C103.4 87.7 101.7 89.7 99.9 91.6C98.1 93.5 96 95.3 93.9 96.9C91.7 98.5 89.4 100 87 101.2C84.6 102.5 82.1 103.6 79.5 104.4C77 105.3 74.3 105.9 71.7 106.3C69.2 106.8 65.3 106.9 64 107L64 107C65.2 106.9 68.9 106.8 71.2 106.3C73.5 105.9 75.8 105.3 77.9 104.4C80 103.6 82.1 102.5 84 101.2C85.9 100 87.8 98.5 89.4 96.9C91.1 95.3 92.6 93.5 94 91.6C95.4 89.7 96.6 87.7 97.7 85.5C98.7 83.3 99.6 81 100.3 78.7C101 76.4 101.6 73.9 102 71.5C102.3 69 102.5 66.5 102.5 64C102.5 61.5 102.3 59 102 56.5C101.6 54.1 101 51.6 100.3 49.3C99.6 47 98.7 44.7 97.7 42.5C96.6 40.3 95.4 38.3 94 36.4C92.6 34.5 91.1 32.7 89.4 31.1C87.8 29.5 85.9 28 84 26.8C82.1 25.5 80 24.4 77.9 23.6C75.8 22.7 73.5 22.1 71.2 21.7C68.9 21.2 65.2 21.1 64 21Z",
    equator: "M21 64C21.1 63.8 21.3 63.2 21.8 62.9C22.4 62.6 23.2 62.5 24.3 62.3C25.3 62.2 26.7 62 28.2 61.9C29.8 61.8 31.6 61.7 33.6 61.6C35.6 61.5 37.8 61.4 40.1 61.3C42.4 61.2 45 61.2 47.5 61.1C50.1 61.1 52.9 61.1 55.6 61C58.4 61 61.2 61 64 61C66.8 61 69.6 61 72.4 61C75.1 61.1 77.9 61.1 80.5 61.1C83 61.2 85.6 61.2 87.9 61.3C90.2 61.4 92.4 61.5 94.4 61.6C96.4 61.7 98.2 61.8 99.8 61.9C101.3 62 102.7 62.2 103.7 62.3C104.8 62.5 105.6 62.6 106.2 62.9C106.7 63.2 106.9 63.8 107 64L107 64C106.9 64.2 106.7 64.8 106.2 65.1C105.6 65.4 104.8 65.5 103.7 65.7C102.7 65.8 101.3 66 99.8 66.1C98.2 66.2 96.4 66.3 94.4 66.4C92.4 66.5 90.2 66.6 87.9 66.7C85.6 66.8 83 66.8 80.5 66.9C77.9 66.9 75.1 66.9 72.4 67C69.6 67 66.8 67 64 67C61.2 67 58.4 67 55.6 67C52.9 66.9 50.1 66.9 47.5 66.9C45 66.8 42.4 66.8 40.1 66.7C37.8 66.6 35.6 66.5 33.6 66.4C31.6 66.3 29.8 66.2 28.2 66.1C26.7 66 25.3 65.8 24.3 65.7C23.2 65.5 22.4 65.4 21.8 65.1C21.3 64.8 21.1 64.2 21 64Z",
    star: "M64 47C67.4 58.9 69.1 60.6 81 64C69.1 67.4 67.4 69.1 64 81C60.6 69.1 58.9 67.4 47 64C58.9 60.6 60.6 58.9 64 47Z",
  },
  compact: {
    meridian: "M64 28C65.1 28.1 68.4 28.2 70.6 28.5C72.8 28.9 75.1 29.5 77.3 30.2C79.5 30.9 81.7 31.8 83.8 32.8C85.9 33.9 88 35.1 89.9 36.4C91.7 37.8 93.6 39.3 95.2 40.9C96.8 42.5 98.3 44.2 99.5 46C100.8 47.8 101.9 49.7 102.8 51.7C103.7 53.6 104.4 55.7 104.8 57.7C105.3 59.8 105.5 61.9 105.5 64C105.5 66.1 105.3 68.2 104.8 70.3C104.4 72.3 103.7 74.4 102.8 76.3C101.9 78.3 100.8 80.2 99.5 82C98.3 83.8 96.8 85.5 95.2 87.1C93.6 88.7 91.7 90.2 89.9 91.6C88 92.9 85.9 94.1 83.8 95.2C81.7 96.2 79.5 97.1 77.3 97.8C75.1 98.5 72.8 99.1 70.6 99.5C68.4 99.8 65.1 99.9 64 100L64 100C65 99.9 68 99.8 69.9 99.5C71.8 99.1 73.6 98.5 75.3 97.8C77 97.1 78.7 96.2 80.2 95.2C81.7 94.1 83.1 92.9 84.4 91.6C85.7 90.2 86.9 88.7 88 87.1C89.1 85.5 90 83.8 90.8 82C91.6 80.2 92.3 78.3 92.8 76.3C93.4 74.4 93.8 72.3 94.1 70.3C94.4 68.2 94.5 66.1 94.5 64C94.5 61.9 94.4 59.8 94.1 57.7C93.8 55.7 93.4 53.6 92.8 51.7C92.3 49.7 91.6 47.8 90.8 46C90 44.2 89.1 42.5 88 40.9C86.9 39.3 85.7 37.8 84.4 36.4C83.1 35.1 81.7 33.9 80.2 32.8C78.7 31.8 77 30.9 75.3 30.2C73.6 29.5 71.8 28.9 69.9 28.5C68 28.2 65 28.1 64 28Z",
    equator: "M28 64C28.1 63.7 28.2 62.7 28.7 62.3C29.1 61.9 29.8 61.7 30.7 61.5C31.6 61.2 32.8 61 34.1 60.8C35.4 60.6 36.9 60.5 38.5 60.3C40.2 60.2 42.1 60.1 44 60C45.9 59.9 48.1 59.8 50.2 59.7C52.4 59.6 54.7 59.6 57 59.6C59.3 59.5 61.7 59.5 64 59.5C66.3 59.5 68.7 59.5 71 59.6C73.3 59.6 75.6 59.6 77.8 59.7C79.9 59.8 82.1 59.9 84 60C85.9 60.1 87.8 60.2 89.5 60.3C91.1 60.5 92.6 60.6 93.9 60.8C95.2 61 96.4 61.2 97.3 61.5C98.2 61.7 98.9 61.9 99.3 62.3C99.8 62.7 99.9 63.7 100 64L100 64C99.9 64.3 99.8 65.3 99.3 65.7C98.9 66.1 98.2 66.3 97.3 66.5C96.4 66.8 95.2 67 93.9 67.2C92.6 67.4 91.1 67.5 89.5 67.7C87.8 67.8 85.9 67.9 84 68C82.1 68.1 79.9 68.2 77.8 68.3C75.6 68.4 73.3 68.4 71 68.4C68.7 68.5 66.3 68.5 64 68.5C61.7 68.5 59.3 68.5 57 68.4C54.7 68.4 52.4 68.4 50.2 68.3C48.1 68.2 45.9 68.1 44 68C42.1 67.9 40.2 67.8 38.5 67.7C36.9 67.5 35.4 67.4 34.1 67.2C32.8 67 31.6 66.8 30.7 66.5C29.8 66.3 29.1 66.1 28.7 65.7C28.2 65.3 28.1 64.3 28 64Z",
    star: "M64 42C68.4 57.4 70.6 59.6 86 64C70.6 68.4 68.4 70.6 64 86C59.6 70.6 57.4 68.4 42 64C57.4 59.6 59.6 57.4 64 42Z",
  },
};

// Bold outlines of A (Ubuntu), अ (Noto Sans Devanagari), あ and 文 (Noto Sans JP), each fitted to a 100-unit box.
// The app speaks English and French, Hindi, Japanese and Chinese; translating flips through their scripts.
const scripts = [{"char":"A","d":"M76.2 99.4Q74.6 94.3 72.7 88.9Q70.8 83.5 68.9 78H30.4Q28.5 83.5 26.6 88.9Q24.7 94.3 23.1 99.4H-0Q5.6 83.5 10.6 69.9Q15.5 56.3 20.3 44.4Q25.1 32.4 29.7 21.6Q34.4 10.8 39.4 0.6H60.6Q65.5 10.8 70.2 21.6Q74.9 32.4 79.7 44.4Q84.5 56.3 89.4 69.9Q94.4 83.5 100 99.4ZM49.5 23Q48.8 25.1 47.4 28.8Q45.9 32.5 44.1 37.4Q42.2 42.2 40 48.1Q37.8 53.9 35.5 60.3H63.6Q61.3 53.9 59.2 48.1Q57.1 42.2 55.1 37.4Q53.2 32.5 51.8 28.8Q50.4 25.1 49.5 23Z"},{"char":"अ","d":"M89 26.9V87.6H72.4V26.9H64.9V13.6H100V26.9ZM36.5 12.4Q44.1 12.4 48.8 14.8Q53.6 17.3 55.8 21.5Q58 25.8 58 31.1Q58 40.4 50.5 46Q43.1 51.7 28.5 52.6L26.3 40.3Q32.5 39.7 35.8 38.6Q39.2 37.4 40.6 35.8Q41.9 34.1 41.9 31.9Q41.9 28.9 40 27.4Q38 25.9 34.4 25.9Q30.9 25.9 27.3 26.9Q23.7 27.9 20.1 30L15.6 17.4Q20.1 15 25.3 13.7Q30.6 12.4 36.5 12.4ZM59.8 61.5Q59.8 71 53.7 76.4Q47.5 81.8 36.9 81.8Q29 81.8 22.6 78.6Q16.2 75.4 10.7 68Q5.2 60.6 -0 47.6L12.9 41.3Q18.2 55 23.3 61.6Q28.3 68.1 34.9 68.1Q39.2 68.1 41.7 66Q44.1 63.8 44.1 59.7Q44.1 55.7 41.3 52.5Q38.5 49.2 33.7 46.3L41.2 43L49.3 42.9Q51.1 44.3 52.9 46.1Q54.7 47.8 55.9 49.7L57.1 51.9Q58.4 53.9 59.1 56.3Q59.8 58.7 59.8 61.5ZM60.5 45.6Q65 45.6 69.3 44.7Q73.5 43.8 77.5 41.7L78.2 55.5Q74.8 56.9 71.3 57.6Q67.7 58.3 64 58.3Q60 58.3 56.2 57.6Q52.4 56.9 49.3 56L47.5 45.9L48.8 44.3Q51.3 45 54.2 45.3Q57.2 45.6 60.5 45.6Z"},{"char":"あ","d":"M48.7 0.4Q48.2 2 47.8 3.5Q47.4 5.1 47.1 6.5Q46 11.8 45.1 18.8Q44.1 25.7 43.6 33.2Q43 40.7 43 47.9Q43 56.9 44 64.4Q44.9 71.9 46.6 78.3Q48.3 84.6 50.1 90.4L36.9 94.3Q35.2 89.2 33.7 82.1Q32.1 75 31.1 66.8Q30.1 58.6 30.1 50.2Q30.1 44.5 30.5 38.7Q30.8 32.9 31.3 27.2Q31.8 21.6 32.4 16.4Q33 11.2 33.5 6.9Q33.7 5.3 33.8 3.4Q33.9 1.5 33.8 0ZM28.2 13.1Q39.1 13.1 48.7 12.6Q58.3 12.1 67.2 11Q76.1 9.8 84.9 7.7L85 21Q79.1 22 71.9 22.9Q64.7 23.7 57 24.3Q49.3 24.9 41.8 25.2Q34.3 25.5 27.8 25.5Q24.8 25.5 21.1 25.3Q17.4 25.2 13.8 25Q10.2 24.8 7.5 24.7L7.1 11.5Q9.1 11.7 12.8 12.1Q16.5 12.5 20.6 12.8Q24.8 13.1 28.2 13.1ZM77.7 29.8Q77.3 30.8 76.7 32.7Q76 34.6 75.4 36.5Q74.7 38.4 74.3 39.6Q71 49.9 66.3 58.4Q61.5 67 56 73.3Q50.5 79.7 45.1 83.7Q39.5 87.9 32.3 91.1Q25.1 94.3 17.7 94.3Q13.6 94.3 10 92.5Q6.5 90.8 4.4 87.1Q2.2 83.4 2.2 77.6Q2.2 71.5 4.8 65.5Q7.3 59.6 11.8 54.2Q16.2 48.8 22.2 44.6Q28.1 40.4 35 37.9Q40.6 35.9 47.3 34.6Q54.1 33.4 60.5 33.4Q71.3 33.4 79.7 37.3Q88 41.1 92.9 47.9Q97.8 54.7 97.8 63.7Q97.8 69.8 95.8 75.6Q93.9 81.4 89.5 86.3Q85 91.2 77.8 94.8Q70.6 98.4 60 100L52.4 87.9Q63.5 86.7 70.3 83Q77.2 79.2 80.4 73.9Q83.6 68.6 83.6 63Q83.6 58.1 80.8 54Q78.1 50 72.8 47.5Q67.5 45 59.7 45Q51.9 45 45.7 46.8Q39.6 48.5 35.5 50.5Q29.8 53.2 25.3 57.4Q20.8 61.6 18.3 66.2Q15.8 70.8 15.8 74.6Q15.8 77.4 17 78.9Q18.3 80.3 21.1 80.3Q25.2 80.3 30.6 77.6Q35.9 74.9 41.2 70Q47.4 64.2 52.9 56.2Q58.4 48.2 61.9 36.3Q62.3 35.1 62.6 33.2Q63 31.4 63.3 29.5Q63.6 27.7 63.7 26.5Z"},{"char":"文","d":"M69.9 24 83.4 27.9Q76.8 46.8 66.3 60.6Q55.8 74.5 41.3 84Q26.9 93.5 8 99.5Q7.3 97.8 5.9 95.5Q4.5 93.3 2.9 91Q1.3 88.7 -0 87.2Q18.2 82.4 31.8 74.1Q45.5 65.8 55 53.4Q64.4 41.1 69.9 24ZM29.3 24.8Q34.7 40.4 44.1 52.8Q53.5 65.2 67.4 73.8Q81.4 82.4 100 86.7Q98.5 88.1 96.8 90.4Q95 92.7 93.4 95.1Q91.9 97.4 90.9 99.2Q71.3 94.1 57.1 84.4Q42.9 74.7 33.1 60.8Q23.4 46.8 16.7 28.6ZM1.9 17.2H98.1V29.5H1.9ZM43.2 0.5H56.2V24.7H43.2Z"}];

function aiBody(drawing, variant, id) {
  const rings = ["top", "mid", "bottom"].filter((name) => drawing[name]);
  // Draw reveals each ribbon along its own circle through a mask, and lights it with a soft glow
  // that travels round the circle, clipped to the ribbons.
  const draws = variant === "draw";
  const defs = draws ? `<defs>${rings.map((name) => `<mask id="${id}-${name}" maskUnits="userSpaceOnUse" x="-32" y="-32" width="192" height="192"><path class="draw draw-${name}" d="${drawing[name].path}" pathLength="1" fill="none" stroke="#fff" stroke-width="28"/></mask>`).join("")}<clipPath id="${id}-rings">${rings.map((name) => `<path d="${drawing[name].shape}"/>`).join("")}</clipPath><radialGradient id="${id}-glow"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".45" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>` : "";
  const shapes = rings.map((name) => `<path class="part ring ring-${name}" d="${drawing[name].shape}"${draws ? ` mask="url(#${id}-${name})"` : ""}/>`).join("");
  const glow = draws ? `<g clip-path="url(#${id}-rings)"><circle class="glow" cx="64" cy="12" r="24" fill="url(#${id}-glow)"/></g>` : "";
  return `${defs}${shapes}${glow}<path class="part star" d="${drawing.star}"/>`;
}

// Searching in a language: the AI mark's two layers as a magnifier's lens round the star, with a handle.
// --lens-origin is the lens centre, which the lens turns and moves about.
const lens = {
  "full": {
    "origin": "46px 62px",
    "top": "M13.1 81A38 38 0 0 1 78.9 43A6 6 0 0 1 68.5 49A26 26 0 0 0 23.5 75A6 6 0 0 1 13.1 81Z",
    "bottom": "M82.7 52.2A38 38 0 0 1 19.1 88.9A6 6 0 0 1 27.6 80.4A26 26 0 0 0 71.1 55.3A6 6 0 0 1 82.7 52.2Z",
    "handle": "M65.8 93.1L91.3 118.6A8 8 0 0 0 102.6 107.3L77.1 81.8A8 8 0 0 0 65.8 93.1Z",
    "star": "M46 45C49.4 56.9 51.1 58.6 63 62C51.1 65.4 49.4 67.1 46 79C42.6 67.1 40.9 65.4 29 62C40.9 58.6 42.6 56.9 46 45Z",
    "tile": {
      "x": 70,
      "y": 4,
      "size": 52,
      "glyph": 30
    }
  },
  "compact": {
    "origin": "44px 62px",
    "top": "M11.5 80.8A37.5 37.5 0 0 1 76.5 43.2A7.5 7.5 0 0 1 63.5 50.7A22.5 22.5 0 0 0 24.5 73.3A7.5 7.5 0 0 1 11.5 80.8Z",
    "bottom": "M80.2 52.3A37.5 37.5 0 0 1 17.5 88.5A7.5 7.5 0 0 1 28.1 77.9A22.5 22.5 0 0 0 65.7 56.2A7.5 7.5 0 0 1 80.2 52.3Z",
    "handle": "M62.4 93.8L87.8 119.3A9.5 9.5 0 0 0 101.3 105.8L75.8 80.4A9.5 9.5 0 0 0 62.4 93.8Z",
    "star": "M44 43C47.8 56.3 49.7 58.2 63 62C49.7 65.8 47.8 67.7 44 81C40.2 67.7 38.3 65.8 25 62C38.3 58.2 40.2 56.3 44 43Z",
    "tile": {
      "x": 68,
      "y": 2,
      "size": 58,
      "glyph": 34
    }
  }
};

// A rounded tile with the script letter knocked through it, plus a mask that cuts whatever sits behind the tile
// away round it. Both lettered marks use it; CSS flips the tile and steps through the scripts.
function letterTile(tile, id) {
  const radius = tile.size * 0.26, cx = tile.x + tile.size / 2, cy = tile.y + tile.size / 2;
  const glyphs = scripts.map(({ char, d }, index) => `<path class="script script-${index}" data-char="${char}" fill="#000" transform="translate(${cx - tile.glyph / 2} ${cy - tile.glyph / 2}) scale(${tile.glyph / 100})" d="${d}"/>`).join("");
  return {
    masks: `<mask id="${id}-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><rect width="128" height="128" fill="#fff"/><rect x="${tile.x - 6}" y="${tile.y - 6}" width="${tile.size + 12}" height="${tile.size + 12}" rx="${radius + 6}" fill="#000"/></mask><mask id="${id}-glyph" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><rect width="128" height="128" fill="#fff"/>${glyphs}</mask>`,
    tile: `<g class="tile"><rect class="part tile-face" x="${tile.x}" y="${tile.y}" width="${tile.size}" height="${tile.size}" rx="${radius}" mask="url(#${id}-glyph)"/></g>`,
  };
}

// Six meridians 60 degrees apart, so the globe looks the same after every sixth of a turn.
// --at is each meridian's longitude at rest; CSS projects it from the turning --lon.
function translateBody(scale, id) {
  const drawing = globe[scale], outline = drawings[scale];
  const [place, box] = scale === "full" ? ["translate(2 2) scale(.76)", { x: 64, y: 64, size: 60, glyph: 34 }] : ["scale(.74)", { x: 58, y: 58, size: 68, glyph: 40 }];
  const { masks, tile } = letterTile(box, id);
  const meridians = [20, 80, 140, 200, 260, 320].map((at) => `<use class="part meridian" href="#${id}-meridian" style="--at:${at}deg"/>`).join("");
  return `<defs><path id="${id}-meridian" d="${drawing.meridian}"/>${masks}</defs><g mask="url(#${id}-gap)"><g transform="${place}"><path class="part equator" d="${drawing.equator}"/><g class="meridians">${meridians}</g><path class="part ring ring-top" d="${outline.top.shape}"/><path class="part ring ring-bottom" d="${outline.bottom.shape}"/><path class="part star" d="${drawing.star}"/></g></g>${tile}`;
}

function searchLanguageBody(scale, id) {
  const drawing = lens[scale];
  const { masks, tile } = letterTile(drawing.tile, id);
  return `<defs>${masks}</defs><g mask="url(#${id}-gap)"><g class="lens" style="--lens-origin:${drawing.origin}"><path class="part handle" d="${drawing.handle}"/><path class="part ring ring-top" d="${drawing.top}"/><path class="part ring ring-bottom" d="${drawing.bottom}"/><path class="part star" d="${drawing.star}"/></g></g>${tile}`;
}

/**
 * The markup inside one mark's 128 by 128 viewBox and the data attributes ai-mark.css keys on.
 * `id` must be unique in the document: it prefixes the mark's mask and path ids.
 */
export function aiMarkParts(size, { shape = "ai", variant = "orbit", id }) {
  const scale = size < 28 ? "compact" : "full";
  const body = shape === "translate" ? translateBody(scale, id) : shape === "search-language" ? searchLanguageBody(scale, id) : aiBody(drawings[scale], variant, id);
  return {
    body,
    attributes: { "data-shape": shape, ...(shape === "ai" ? { "data-variant": variant } : { "data-lettered": "" }), "data-scale": scale },
  };
}

// A page of screening answers can start or stop a thousand marks in one frame. Asking each mark for its
// animations is quadratic in Chromium, so marks queue the question and one document.getAnimations() per
// frame answers them all. The last request a mark makes in a frame wins.
const queued = new Map();
function withAnimations(svg, callback) {
  if (!queued.size) requestAnimationFrame(answerQueued);
  queued.set(svg, callback);
}
function answerQueued() {
  const jobs = new Map(queued);
  queued.clear();
  const running = new Map();
  for (const animation of document.getAnimations()) {
    const svg = animation.effect?.target?.closest?.("svg.ai-mark");
    if (jobs.has(svg)) (running.get(svg) ?? running.set(svg, []).get(svg)).push(animation);
  }
  for (const [svg, callback] of jobs) callback(running.get(svg) ?? []);
}
const settle = (svg, gesture, animations) => Promise.all(animations.map((animation) => animation.finished)).then(() => {
  if (svg.dataset.play === gesture) svg.removeAttribute("data-play");
}, () => {});

// Load and hover play once. Hover waits for a running gesture instead of cutting it off.
export function play(svg, gesture) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (gesture === "hover" && svg.dataset.play) return;
  if (gesture === "loop" && svg.dataset.play === "loop") {
    // Work started again before the loop settled: keep the cycle that is playing.
    withAnimations(svg, (animations) => animations.forEach((animation) => animation.effect.updateTiming({ iterations: Infinity })));
    return;
  }
  // A new gesture starts its own animations. Only replaying the one already set needs a style flush to restart.
  if (svg.dataset.play === gesture) {
    svg.removeAttribute("data-play");
    svg.getBoundingClientRect();
  }
  svg.dataset.play = gesture;
  if (gesture !== "loop") withAnimations(svg, (animations) => svg.dataset.play === gesture && settle(svg, gesture, animations));
}

// A loop finishes the cycle it is in and settles at rest instead of snapping back.
export function stop(svg) {
  if (svg.dataset.play !== "loop") return;
  withAnimations(svg, (animations) => {
    if (svg.dataset.play !== "loop") return;
    for (const animation of animations) animation.effect.updateTiming({ iterations: (animation.effect.getComputedTiming().currentIteration ?? 0) + 1 });
    settle(svg, "loop", animations);
  });
}
