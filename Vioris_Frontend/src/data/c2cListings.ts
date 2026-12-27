import type { C2CListing, SafeExchangeHub } from '../types/vioris';
import { VERIFIED_SAFE_HUBS } from './safeExchangeHubs';

// 20 C2C Pass & Trade listings imported from Drive: 20_Tin_Dang_C2C_Mau_Vioris.xlsx
export const C2C_LISTINGS: C2CListing[] = [
  {
    "id": "c2c-001",
    "skuId": "sku-1",
    "skuCode": "PM-675-MAC-S",
    "countryCode": "VN",
    "city": "TP.HCM",
    "type": "PASS",
    "titleEn": "Labubu Exciting Macaron V1 - Lychee Berry (Check card, nguyên seal túi)",
    "titleVi": "[Pass] Labubu Exciting Macaron V1 - Lychee Berry (Check card, nguyên seal túi)",
    "descriptionEn": "Mình mở trúng trùng bé Lychee Berry hồng dâu từ store POP MART, mới bóc đáy hộp xem card, túi foil nguyên seal chưa xé. Bao check QR tag vải và hộp trực tiếp tại quán.",
    "descriptionVi": "Mình mở trúng trùng bé Lychee Berry hồng dâu từ store POP MART, mới bóc đáy hộp xem card, túi foil nguyên seal chưa xé. Bao check QR tag vải và hộp trực tiếp tại quán.",
    "sellerName": "Minh Quân",
    "sellerAvatar": "MQ",
    "district": "TP.HCM · Quận 1",
    "suggestedHubName": "Starbucks Vincom Dong Khoi (Q.1)",
    "latitude": 10.786052,
    "longitude": 106.6929,
    "priceVnd": 520000,
    "priceUsd": 20.11,
    "priceGbp": 15.39,
    "condition": "Check Card / Seal túi",
    "imageUrl": "./images/labubu-macaron.jpg",
    "verified": true
  },
  {
    "id": "c2c-002",
    "skuId": "sku-4",
    "skuCode": "PM-675-MAC-SEC",
    "countryCode": "US",
    "city": "NYC",
    "type": "PASS",
    "titleEn": "[WTS NYC] Labubu Exciting Macaron Secret - Chestnut Cocoa (1/72) w/ POP MART Receipt",
    "titleVi": "[WTS NYC] Labubu Exciting Macaron Secret - Chestnut Cocoa (1/72) w/ POP MART Receipt",
    "descriptionEn": "Pulled Chestnut Cocoa Secret from POP MART WTC. Box opened neatly from bottom to verify card, inner bag sealed. Happy to let buyer scan official anti-counterfeit QR in person.",
    "descriptionVi": "Pulled Chestnut Cocoa Secret from POP MART WTC. Box opened neatly from bottom to verify card, inner bag sealed. Happy to let buyer scan official anti-counterfeit QR in person.",
    "sellerName": "Maya Lin",
    "sellerAvatar": "ML",
    "district": "NYC · Financial District / WTC",
    "suggestedHubName": "Blue Bottle Coffee (World Trade Center, NYC)",
    "latitude": 40.69866,
    "longitude": -73.999151,
    "priceVnd": 2457000,
    "priceUsd": 95,
    "priceGbp": 72.73,
    "condition": "Check Card / Seal túi",
    "imageUrl": "./images/labubu-macaron.jpg",
    "verified": true
  },
  {
    "id": "c2c-003",
    "skuId": "sku-7",
    "skuCode": "PM-1372-HAS-SET",
    "countryCode": "VN",
    "city": "Hà Nội",
    "type": "PASS",
    "titleEn": "Full Set 6 hộp Labubu Have a Seat V2 nguyên seal bọc màng co",
    "titleVi": "[Pass] Full Set 6 hộp Labubu Have a Seat V2 nguyên seal bọc màng co",
    "descriptionEn": "Dư 1 set nguyên seal 6 hộp Labubu V2 mua chính hãng POP MART VN, còn nguyên màng co chưa khui (có cơ hội trúng Secret Duoduo). Giao dịch trực tiếp tại TTTM có camera cho yên tâm.",
    "descriptionVi": "Dư 1 set nguyên seal 6 hộp Labubu V2 mua chính hãng POP MART VN, còn nguyên màng co chưa khui (có cơ hội trúng Secret Duoduo). Giao dịch trực tiếp tại TTTM có camera cho yên tâm.",
    "sellerName": "Hoàng Nam",
    "sellerAvatar": "HN",
    "district": "Hà Nội · Ba Đình",
    "suggestedHubName": "Starbucks Vincom Metropolis (Ba Đình, HN)",
    "latitude": 21.04774,
    "longitude": 105.822964,
    "priceVnd": 2750000,
    "priceUsd": 106.33,
    "priceGbp": 81.4,
    "condition": "New Full Seal",
    "imageUrl": "./images/labubu-macaron.jpg",
    "verified": true
  },
  {
    "id": "c2c-004",
    "skuId": "sku-10",
    "skuCode": "PM-LABU-04",
    "countryCode": "UK",
    "city": "London",
    "type": "PASS",
    "titleEn": "[WTS London] Labubu Big into Energy V3 Secret - ID (Black) Brand New",
    "titleVi": "[WTS London] Labubu Big into Energy V3 Secret - ID (Black) Brand New",
    "descriptionEn": "Authentic Labubu V3 Secret ID pulled from POP MART Oxford Street flagship. Comes with original box, card, and receipt. Cashless or instant bank transfer at safe hub after QR verification.",
    "descriptionVi": "Authentic Labubu V3 Secret ID pulled from POP MART Oxford Street flagship. Comes with original box, card, and receipt. Cashless or instant bank transfer at safe hub after QR verification.",
    "sellerName": "Oliver W.",
    "sellerAvatar": "OW",
    "district": "London · Oxford Street / St Giles",
    "suggestedHubName": "Blank Street Coffee (110 New Oxford St, London)",
    "latitude": 51.508634,
    "longitude": -0.142886,
    "priceVnd": 2297000,
    "priceUsd": 88.83,
    "priceGbp": 68,
    "condition": "Check Card / Mint",
    "imageUrl": "./images/labubu-energy.jpg",
    "verified": true
  },
  {
    "id": "c2c-005",
    "skuId": "sku-13",
    "skuCode": "PM-1060-FIW-DOLL",
    "countryCode": "US",
    "city": "LA",
    "type": "PASS",
    "titleEn": "[WTS LA] Labubu Fall in Wild 40cm Vinyl Plush Doll (New Sealed Box)",
    "titleVi": "[WTS LA] Labubu Fall in Wild 40cm Vinyl Plush Doll (New Sealed Box)",
    "descriptionEn": "Brand new unopened 40cm Fall in Wild Labubu purchased at POP MART Westfield Century City. Box corners are crisp 10/10. Meet-up right inside Century City mall.",
    "descriptionVi": "Brand new unopened 40cm Fall in Wild Labubu purchased at POP MART Westfield Century City. Box corners are crisp 10/10. Meet-up right inside Century City mall.",
    "sellerName": "Maya Lin",
    "sellerAvatar": "ML",
    "district": "LA · Century City",
    "suggestedHubName": "Blue Bottle Coffee (Westfield Century City, LA)",
    "latitude": 34.070659,
    "longitude": -118.410031,
    "priceVnd": 2974000,
    "priceUsd": 115,
    "priceGbp": 88.04,
    "condition": "New Full Seal",
    "imageUrl": "./images/labubu-macaron.jpg",
    "verified": true
  },
  {
    "id": "c2c-006",
    "skuId": "sku-16",
    "skuCode": "PM-LABU-06",
    "countryCode": "VN",
    "city": "TP.HCM",
    "type": "PASS",
    "titleEn": "Zimomo I Found You 58cm (Nâu) Full Box + Túi Tote POP MART",
    "titleVi": "[Pass] Zimomo I Found You 58cm (Nâu) Full Box + Túi Tote POP MART",
    "descriptionEn": "Cần pass bé Zimomo Nâu 58cm chính hãng mua tại POP MART VN, trưng tủ kính sạch đẹp 99%, đầy đủ hộp lớn và túi tote đi kèm. Ưu tiên hẹn xem hàng trực tiếp tại Landmark 81.",
    "descriptionVi": "Cần pass bé Zimomo Nâu 58cm chính hãng mua tại POP MART VN, trưng tủ kính sạch đẹp 99%, đầy đủ hộp lớn và túi tote đi kèm. Ưu tiên hẹn xem hàng trực tiếp tại Landmark 81.",
    "sellerName": "Lan Anh",
    "sellerAvatar": "LA",
    "district": "TP.HCM · Bình Thạnh",
    "suggestedHubName": "Starbucks (Landmark 81, Bình Thạnh)",
    "latitude": 10.779025,
    "longitude": 106.734909,
    "priceVnd": 5200000,
    "priceUsd": 201.06,
    "priceGbp": 153.92,
    "condition": "Like New 99% Fullbox",
    "imageUrl": "./images/labubu-energy.jpg",
    "verified": true
  },
  {
    "id": "c2c-007",
    "skuId": "sku-19",
    "skuCode": "PM-LABU-07",
    "countryCode": "UK",
    "city": "London",
    "type": "PASS",
    "titleEn": "[WTS London] Zimomo Angel in Clouds 58cm White Plush - Unopened w/ Tote",
    "titleVi": "[WTS London] Zimomo Angel in Clouds 58cm White Plush - Unopened w/ Tote",
    "descriptionEn": "Selling my spare Zimomo Angel in Clouds (58cm) from POP MART Charing Cross Rd drop. Completely sealed in shipping carton + official tote bag. Safe handoff near Seven Dials.",
    "descriptionVi": "Selling my spare Zimomo Angel in Clouds (58cm) from POP MART Charing Cross Rd drop. Completely sealed in shipping carton + official tote bag. Safe handoff near Seven Dials.",
    "sellerName": "Oliver W.",
    "sellerAvatar": "OW",
    "district": "London · Seven Dials / Covent Garden",
    "suggestedHubName": "WatchHouse Seven Dials (London)",
    "latitude": 51.520868,
    "longitude": -0.136371,
    "priceVnd": 7263000,
    "priceUsd": 280.84,
    "priceGbp": 215,
    "condition": "New Full Seal",
    "imageUrl": "./images/labubu-energy.jpg",
    "verified": true
  },
  {
    "id": "c2c-008",
    "skuId": "sku-22",
    "skuCode": "FIG-POPM-POPLANDEX0004",
    "countryCode": "VN",
    "city": "Hà Nội",
    "type": "PASS",
    "titleEn": "Mokoko Close to Sweet V1 Pendant (Độc quyền POP LAND Bắc Kinh)",
    "titleVi": "[Pass] Mokoko Close to Sweet V1 Pendant (Độc quyền POP LAND Bắc Kinh)",
    "descriptionEn": "Bé Mokoko hồng thơm mùi hoa mua trực tiếp tại công viên POP LAND Bắc Kinh, còn nguyên hộp trong và tem nhãn. Nhận giao dịch tận tay kiểm tra mùi hương & chi tiết trước khi chuyển khoản.",
    "descriptionVi": "Bé Mokoko hồng thơm mùi hoa mua trực tiếp tại công viên POP LAND Bắc Kinh, còn nguyên hộp trong và tem nhãn. Nhận giao dịch tận tay kiểm tra mùi hương & chi tiết trước khi chuyển khoản.",
    "sellerName": "Thảo Vy",
    "sellerAvatar": "TV",
    "district": "Hà Nội · Ba Đình",
    "suggestedHubName": "Starbucks Lotte Liễu Giai (Ba Đình, HN)",
    "latitude": 21.02035,
    "longitude": 105.8256,
    "priceVnd": 2050000,
    "priceUsd": 79.27,
    "priceGbp": 60.68,
    "condition": "New Full Seal",
    "imageUrl": "./images/labubu-macaron.jpg",
    "verified": true
  },
  {
    "id": "c2c-009",
    "skuId": "sku-25",
    "skuCode": "PM-1681-CA-S",
    "countryCode": "VN",
    "city": "TP.HCM",
    "type": "TRADE",
    "titleEn": "Đổi Crybaby Crying Again - Love Makes Us Cry lấy Duck You hoặc I'll Give You All My Love",
    "titleVi": "[Trade] Đổi Crybaby Crying Again - Love Makes Us Cry lấy Duck You hoặc I'll Give You All My Love",
    "descriptionEn": "Mình mở dư bé Gấu nâu (Love Makes Us Cry) nguyên seal túi, muốn trade ngang sang bé Vịt vàng (Duck You) hoặc Thỏ hồng cùng dòng Crying Again. Nếu mua đứt giá 650k.",
    "descriptionVi": "Mình mở dư bé Gấu nâu (Love Makes Us Cry) nguyên seal túi, muốn trade ngang sang bé Vịt vàng (Duck You) hoặc Thỏ hồng cùng dòng Crying Again. Nếu mua đứt giá 650k.",
    "wantsEn": "Check Card / Seal túi",
    "wantsVi": "Check Card / Seal túi",
    "sellerName": "Minh Quân",
    "sellerAvatar": "MQ",
    "district": "TP.HCM · Quận 1",
    "suggestedHubName": "Phê La - Trường Sơn (Q.10, TP.HCM)",
    "latitude": 10.794052,
    "longitude": 106.7109,
    "priceVnd": 650000,
    "priceUsd": 25.13,
    "priceGbp": 19.24,
    "condition": "Check Card / Seal túi",
    "imageUrl": "./images/crybaby-plush.jpg",
    "verified": true
  },
  {
    "id": "c2c-010",
    "skuId": "sku-28",
    "skuCode": "PM-1681-CA-SEC",
    "countryCode": "US",
    "city": "NYC",
    "type": "TRADE",
    "titleEn": "[WTT/WTS NYC] Crybaby Crying Again Secret Baby Blonde -> Trade for Labubu Flip With Me + Cash",
    "titleVi": "[WTT/WTS NYC] Crybaby Crying Again Secret Baby Blonde -> Trade for Labubu Flip With Me + Cash",
    "descriptionEn": "Looking to trade my authentic Crybaby Crying Again Super Secret (Baby Blonde, 1/144) for a sealed Labubu Flip With Me or sell outright at $110. Meet-up at Empire State Starbucks Reserve.",
    "descriptionVi": "Looking to trade my authentic Crybaby Crying Again Super Secret (Baby Blonde, 1/144) for a sealed Labubu Flip With Me or sell outright at $110. Meet-up at Empire State Starbucks Reserve.",
    "wantsEn": "Check Card / Mint",
    "wantsVi": "Check Card / Mint",
    "sellerName": "Kevin Tran",
    "sellerAvatar": "KT",
    "district": "NYC · Midtown South / Herald Square",
    "suggestedHubName": "Starbucks Reserve - Empire State Building (NYC)",
    "latitude": 40.740244,
    "longitude": -73.998107,
    "priceVnd": 2845000,
    "priceUsd": 110,
    "priceGbp": 84.21,
    "condition": "Check Card / Mint",
    "imageUrl": "./images/crybaby-plush.jpg",
    "verified": true
  },
  {
    "id": "c2c-011",
    "skuId": "sku-31",
    "skuCode": "PM-1079-PPG",
    "countryCode": "UK",
    "city": "London",
    "type": "TRADE",
    "titleEn": "[WTT London] Crybaby x Powerpuff Girls Bubbles -> Looking for Blossom or Buttercup",
    "titleVi": "[WTT London] Crybaby x Powerpuff Girls Bubbles -> Looking for Blossom or Buttercup",
    "descriptionEn": "Got a duplicate Bunny Bubbles from POP MART Westfield London. Box opened carefully, foil sealed. Prefer straight 1:1 swap for Bunny Blossom/Buttercup (reference value £22).",
    "descriptionVi": "Got a duplicate Bunny Bubbles from POP MART Westfield London. Box opened carefully, foil sealed. Prefer straight 1:1 swap for Bunny Blossom/Buttercup (reference value £22).",
    "wantsEn": "Check Card / Seal túi",
    "wantsVi": "Check Card / Seal túi",
    "sellerName": "Chloe M.",
    "sellerAvatar": "CM",
    "district": "London · White City / Shepherd's Bush",
    "suggestedHubName": "Starbucks Coffee (Westfield London)",
    "latitude": 51.519179,
    "longitude": -0.215593,
    "priceVnd": 743000,
    "priceUsd": 28.74,
    "priceGbp": 22,
    "condition": "Check Card / Seal túi",
    "imageUrl": "./images/crybaby-plush.jpg",
    "verified": true
  },
  {
    "id": "c2c-012",
    "skuId": "sku-34",
    "skuCode": "PM-CRYB-12",
    "countryCode": "VN",
    "city": "Hà Nội",
    "type": "PASS",
    "titleEn": "Crybaby Vacation Mode On (Dòng 2025) - Hộp lẻ nguyên seal mua store",
    "titleVi": "[Pass] Crybaby Vacation Mode On (Dòng 2025) - Hộp lẻ nguyên seal mua store",
    "descriptionEn": "Mua dư 2 hộp lẻ Crybaby Vacation Mode On tại store POP MART, nguyên seal chưa check card. Pass lại sát giá gốc cho bạn nào thích tự tay unbox.",
    "descriptionVi": "Mua dư 2 hộp lẻ Crybaby Vacation Mode On tại store POP MART, nguyên seal chưa check card. Pass lại sát giá gốc cho bạn nào thích tự tay unbox.",
    "sellerName": "Thảo Vy",
    "sellerAvatar": "TV",
    "district": "Hà Nội · Hoàn Kiếm",
    "suggestedHubName": "All Day Coffee (37 Quang Trung, Hoàn Kiếm, HN)",
    "latitude": 21.004579,
    "longitude": 105.861361,
    "priceVnd": 585000,
    "priceUsd": 22.62,
    "priceGbp": 17.32,
    "condition": "New Full Seal",
    "imageUrl": "./images/crybaby-plush.jpg",
    "verified": true
  },
  {
    "id": "c2c-013",
    "skuId": "sku-37",
    "skuCode": "PM-BAB-9788",
    "countryCode": "VN",
    "city": "TP.HCM",
    "type": "TRADE",
    "titleEn": "[Trade/Pass] Baby Three 400% V1 Thỏ Hồng mắt Dora đổi sang Cáo/Gấu mắt nước",
    "titleVi": "[Trade/Pass] Baby Three 400% V1 Thỏ Hồng mắt Dora đổi sang Cáo/Gấu mắt nước",
    "descriptionEn": "Bé Baby Three 400% V1 màu hồng cực xinh, mặt mắt Dora thơm nhẹ, đầy đủ box & card. Nhận trade ngang dòng 400% mắt nước hoặc pass nhanh 950k tại Phú Mỹ Hưng.",
    "descriptionVi": "Bé Baby Three 400% V1 màu hồng cực xinh, mặt mắt Dora thơm nhẹ, đầy đủ box & card. Nhận trade ngang dòng 400% mắt nước hoặc pass nhanh 950k tại Phú Mỹ Hưng.",
    "wantsEn": "Unseal / Fullbox 99%",
    "wantsVi": "Unseal / Fullbox 99%",
    "sellerName": "Minh Quân",
    "sellerAvatar": "MQ",
    "district": "TP.HCM · Quận 7",
    "suggestedHubName": "Starbucks (Crescent Strip, Q.7, TP.HCM)",
    "latitude": 10.736981,
    "longitude": 106.709692,
    "priceVnd": 950000,
    "priceUsd": 36.73,
    "priceGbp": 28.12,
    "condition": "Unseal / Fullbox 99%",
    "imageUrl": "./images/baby-three.jpg",
    "verified": true
  },
  {
    "id": "c2c-014",
    "skuId": "sku-40",
    "skuCode": "PM-SKU-7388",
    "countryCode": "US",
    "city": "LA",
    "type": "TRADE",
    "titleEn": "[WTT LA] Skullpanda L'impressionnisme Plush - Trade Mist for Dew or Pond",
    "titleVi": "[WTT LA] Skullpanda L'impressionnisme Plush - Trade Mist for Dew or Pond",
    "descriptionEn": "Opened duplicate Mist from Skullpanda L'impressionnisme 2025 plush series. Brand new with card and box. Looking to swap in person in Arts District (reference value $28).",
    "descriptionVi": "Opened duplicate Mist from Skullpanda L'impressionnisme 2025 plush series. Brand new with card and box. Looking to swap in person in Arts District (reference value $28).",
    "wantsEn": "Check Card / Seal túi",
    "wantsVi": "Check Card / Seal túi",
    "sellerName": "Maya Lin",
    "sellerAvatar": "ML",
    "district": "LA · Arts District / Downtown LA",
    "suggestedHubName": "Blue Bottle Coffee (Arts District, LA)",
    "latitude": 34.027089,
    "longitude": -118.219548,
    "priceVnd": 724000,
    "priceUsd": 28,
    "priceGbp": 21.44,
    "condition": "Check Card / Seal túi",
    "imageUrl": "./images/skullpanda-figure.jpg",
    "verified": true
  },
  {
    "id": "c2c-015",
    "skuId": "sku-43",
    "skuCode": "ATSH-FANZONE",
    "countryCode": "VN",
    "city": "Hà Nội",
    "type": "PASS",
    "titleEn": "1 vé Fanzone A Concert Anh Trai Say Hi - Giao dịch đối chiếu app Ticketbox",
    "titleVi": "[Nhượng vé] 1 vé Fanzone A Concert Anh Trai Say Hi - Giao dịch đối chiếu app Ticketbox",
    "descriptionEn": "Bận lịch công tác đột xuất nên cần nhượng lại 1 vé Fanzone A chính chủ trên app Ticketbox. Gặp trực tiếp tại cafe trung tâm để chuyển vé/đối chiếu thông tin chính chủ trước khi thanh toán.",
    "descriptionVi": "Bận lịch công tác đột xuất nên cần nhượng lại 1 vé Fanzone A chính chủ trên app Ticketbox. Gặp trực tiếp tại cafe trung tâm để chuyển vé/đối chiếu thông tin chính chủ trước khi thanh toán.",
    "sellerName": "Hoàng Nam",
    "sellerAvatar": "HN",
    "district": "Hà Nội · Cầu Giấy",
    "suggestedHubName": "Starbucks IPH (Xuân Thủy, Cầu Giấy, HN)",
    "latitude": 21.051972,
    "longitude": 105.791443,
    "priceVnd": 3200000,
    "priceUsd": 123.73,
    "priceGbp": 94.72,
    "condition": "E-Ticket Chính Chủ",
    "imageUrl": "./images/concert-vip-ticket.jpg",
    "verified": true
  },
  {
    "id": "c2c-016",
    "skuId": "sku-46",
    "skuCode": "ATSH-SVIP",
    "countryCode": "VN",
    "city": "TP.HCM",
    "type": "PASS",
    "titleEn": "Cặp vé SVIP ngồi gần sân khấu Concert Anh Trai Say Hi (giá lẻ 1 vé)",
    "titleVi": "[Nhượng vé] Cặp vé SVIP ngồi gần sân khấu Concert Anh Trai Say Hi (giá lẻ 1 vé)",
    "descriptionEn": "Còn dư 1 vé SVIP (mua 2 vé nhưng bạn hủy phút chót). Hỗ trợ đi chung hoặc bàn giao xác nhận vé Ticketbox tận tay tại Saigon Centre, không cọc trước.",
    "descriptionVi": "Còn dư 1 vé SVIP (mua 2 vé nhưng bạn hủy phút chót). Hỗ trợ đi chung hoặc bàn giao xác nhận vé Ticketbox tận tay tại Saigon Centre, không cọc trước.",
    "sellerName": "Thảo Vy",
    "sellerAvatar": "TV",
    "district": "TP.HCM · Quận 1",
    "suggestedHubName": "Highlands Coffee (Saigon Centre, Q.1)",
    "latitude": 10.765256,
    "longitude": 106.687578,
    "priceVnd": 5200000,
    "priceUsd": 201.06,
    "priceGbp": 153.92,
    "condition": "E-Ticket Chính Chủ",
    "imageUrl": "./images/concert-vip-ticket.jpg",
    "verified": true
  },
  {
    "id": "c2c-017",
    "skuId": "sku-49",
    "skuCode": "CONCERT-US-OR27",
    "countryCode": "US",
    "city": "NYC",
    "type": "PASS",
    "titleEn": "[WTS NYC] 1x Olivia Rodrigo - The Unraveled Tour (Barclays Center, Feb 19, 2027) Sec 108",
    "titleVi": "[WTS NYC] 1x Olivia Rodrigo - The Unraveled Tour (Barclays Center, Feb 19, 2027) Sec 108",
    "descriptionEn": "Selling 1 verified Ticketmaster ticket for Olivia Rodrigo at Barclays Center (Fri, Feb 19, 2027, Lower Bowl Sec 108). In-person Ticketmaster transfer at Hudson Yards so both sides verify instantly.",
    "descriptionVi": "Selling 1 verified Ticketmaster ticket for Olivia Rodrigo at Barclays Center (Fri, Feb 19, 2027, Lower Bowl Sec 108). In-person Ticketmaster transfer at Hudson Yards so both sides verify instantly.",
    "sellerName": "Maya Lin",
    "sellerAvatar": "ML",
    "district": "NYC · Hudson Yards / West Side",
    "suggestedHubName": "Blue Bottle Coffee (Hudson Yards, NYC)",
    "latitude": 40.76538,
    "longitude": -73.992065,
    "priceVnd": 12414000,
    "priceUsd": 480,
    "priceGbp": 367.46,
    "condition": "Ticketmaster Transfer",
    "imageUrl": "./images/concert-vip-ticket.jpg",
    "verified": true
  },
  {
    "id": "c2c-018",
    "skuId": "sku-2",
    "skuCode": "CONCERT-US-GA26",
    "countryCode": "US",
    "city": "LA",
    "type": "PASS",
    "titleEn": "[WTS LA] 1x Gracie Abrams - The Look at My Life Tour (Kia Forum, Dec 19, 2026) Sec 126",
    "titleVi": "[WTS LA] 1x Gracie Abrams - The Look at My Life Tour (Kia Forum, Dec 19, 2026) Sec 126",
    "descriptionEn": "Extra Ticketmaster seat for Gracie Abrams Saturday show at The Kia Forum (Dec 19, 2026). Lower level view. Meet in Beverly Hills to complete live Ticketmaster mobile transfer.",
    "descriptionVi": "Extra Ticketmaster seat for Gracie Abrams Saturday show at The Kia Forum (Dec 19, 2026). Lower level view. Meet in Beverly Hills to complete live Ticketmaster mobile transfer.",
    "sellerName": "Jason Park",
    "sellerAvatar": "JP",
    "district": "LA · Beverly Hills",
    "suggestedHubName": "Urth Caffe Beverly Hills (LA)",
    "latitude": 34.046669,
    "longitude": -118.3864,
    "priceVnd": 4785000,
    "priceUsd": 185,
    "priceGbp": 141.63,
    "condition": "Ticketmaster Transfer",
    "imageUrl": "./images/concert-vip-ticket.jpg",
    "verified": true
  },
  {
    "id": "c2c-019",
    "skuId": "sku-5",
    "skuCode": "CONCERT-UK-AES27-L1",
    "countryCode": "UK",
    "city": "London",
    "type": "PASS",
    "titleEn": "[WTS London] 1x aespa LIVE TOUR SYNK : Complæxity (The O2, Jan 16, 2027) Block 102",
    "titleVi": "[WTS London] 1x aespa LIVE TOUR SYNK : Complæxity (The O2, Jan 16, 2027) Block 102",
    "descriptionEn": "Selling 1 spare Lower Tier Block 102 ticket for aespa at The O2 Arena London (Sat, Jan 16, 2027). Official AXS / O2 app transfer done face-to-face at Westfield Stratford.",
    "descriptionVi": "Selling 1 spare Lower Tier Block 102 ticket for aespa at The O2 Arena London (Sat, Jan 16, 2027). Official AXS / O2 app transfer done face-to-face at Westfield Stratford.",
    "sellerName": "Oliver W.",
    "sellerAvatar": "OW",
    "district": "London · Stratford",
    "suggestedHubName": "Starbucks Coffee (Westfield Stratford City, London)",
    "latitude": 51.551839,
    "longitude": -0.016742,
    "priceVnd": 5236000,
    "priceUsd": 202.47,
    "priceGbp": 155,
    "condition": "AXS / O2 App Transfer",
    "imageUrl": "./images/concert-vip-ticket.jpg",
    "verified": true
  },
  {
    "id": "c2c-020",
    "skuId": "sku-8",
    "skuCode": "CONCERT-UK-AES27-FL",
    "countryCode": "UK",
    "city": "London",
    "type": "PASS",
    "titleEn": "[WTS London] 1x aespa LIVE TOUR SYNK : Complæxity (The O2, Jan 16, 2027) Floor Standing",
    "titleVi": "[WTS London] 1x aespa LIVE TOUR SYNK : Complæxity (The O2, Jan 16, 2027) Floor Standing",
    "descriptionEn": "Have 1 extra Floor Standing ticket for aespa London O2 show (Jan 16, 2027). Happy to show original Ticketmaster UK confirmation and transfer live in person near Soho.",
    "descriptionVi": "Have 1 extra Floor Standing ticket for aespa London O2 show (Jan 16, 2027). Happy to show original Ticketmaster UK confirmation and transfer live in person near Soho.",
    "sellerName": "Chloe M.",
    "sellerAvatar": "CM",
    "district": "London · Soho (Golden Square)",
    "suggestedHubName": "Kiss the Hippo Coffee Soho (London)",
    "latitude": 51.499716,
    "longitude": -0.1249,
    "priceVnd": 6588000,
    "priceUsd": 254.72,
    "priceGbp": 195,
    "condition": "Ticketmaster UK Transfer",
    "imageUrl": "./images/concert-vip-ticket.jpg",
    "verified": true
  }
];

const EARTH_RADIUS_M = 6371008.8;
function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Picks the fairest verified Safe Exchange Hub using minimax geometry
 * adapted from fair-meet-osrm-engine (`geo.js`).
 */
export const MAX_FAIR_MEET_RADIUS_METERS = 60_000;
export const OUT_OF_REGION_DISTANCE_METERS = 90_000;

export function normalizeCityKey(rawCity?: string): string {
  if (!rawCity) return '';
  const cleaned = rawCity
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    cleaned === 'tp hcm' ||
    cleaned === 'tphcm' ||
    cleaned === 'hcm' ||
    cleaned.includes('ho chi minh') ||
    cleaned.includes('saigon') ||
    cleaned.includes('sai gon')
  ) {
    return 'ho chi minh';
  }
  if (cleaned === 'hn' || cleaned.includes('ha noi') || cleaned.includes('hanoi')) {
    return 'ha noi';
  }
  if (cleaned.includes('da nang') || cleaned.includes('danang')) {
    return 'da nang';
  }
  if (
    cleaned === 'nyc' ||
    cleaned.includes('new york') ||
    cleaned.includes('manhattan') ||
    cleaned.includes('brooklyn')
  ) {
    return 'new york';
  }
  if (cleaned === 'la' || cleaned.includes('los angeles')) {
    return 'los angeles';
  }
  if (cleaned.includes('london')) {
    return 'london';
  }
  if (cleaned.includes('seoul')) {
    return 'seoul';
  }
  if (cleaned.includes('singapore')) {
    return 'singapore';
  }
  return cleaned;
}

export function selectFairestHubForParticipants(
  participants: Array<{ latitude: number; longitude: number }>,
  regionOrCityFilter = 'TP.HCM',
  availableHubs: SafeExchangeHub[] = VERIFIED_SAFE_HUBS
): SafeExchangeHub {
  const normFilterKey = normalizeCityKey(regionOrCityFilter);
  const rawLower = regionOrCityFilter.trim().toLowerCase();
  const anchorParticipant = participants[0];

  const cityMatches = availableHubs.filter((h) => {
    const hubCityKey = normalizeCityKey(h.city);
    return (
      (normFilterKey.length > 0 && hubCityKey === normFilterKey) ||
      h.city.toLowerCase() === rawLower ||
      h.countryCode.toLowerCase() === rawLower
    );
  });

  const localCityPool = anchorParticipant
    ? cityMatches.filter(
        (h) => haversineMeters(anchorParticipant, h) <= MAX_FAIR_MEET_RADIUS_METERS
      )
    : cityMatches;

  const proximityPool = anchorParticipant
    ? availableHubs.filter(
        (h) => haversineMeters(anchorParticipant, h) <= MAX_FAIR_MEET_RADIUS_METERS
      )
    : [];

  const candidates =
    localCityPool.length > 0
      ? localCityPool
      : proximityPool.length > 0
        ? proximityPool
        : cityMatches.length > 0
          ? cityMatches
          : availableHubs;

  let best = candidates[0];
  let bestScore = Infinity;

  for (const hub of candidates) {
    const distances = participants.map((p) => haversineMeters(p, hub));
    const maxDist = Math.max(...distances);
    const sumDist = distances.reduce((acc, d) => acc + d, 0);
    const composite = maxDist * 1.4 + sumDist * 0.25;
    if (composite < bestScore) {
      bestScore = composite;
      best = hub;
    }
  }
  return best;
}

/**
 * Privacy-safe 2-person meetup context (1 Seller + 1 Buyer converging to 1 central Safe Hub).
 * Seller location only uses public district centroid; exact coordinates are NEVER displayed on UI map.
 */
export function buildTwoPersonMeetupContext(
  listing: C2CListing,
  buyerArea: {
    name: string;
    district: string;
    latitude: number;
    longitude: number;
  },
  availableHubs: SafeExchangeHub[] = VERIFIED_SAFE_HUBS
): {
  seller: {
    id: string;
    name: string;
    publicDistrict: string;
    avatarCode: string;
    latitude: number;
    longitude: number;
  };
  buyer: {
    id: string;
    name: string;
    publicDistrict: string;
    avatarCode: string;
    latitude: number;
    longitude: number;
  };
  hub: SafeExchangeHub;
} {
  const sellerCityKey = normalizeCityKey(listing.city);
  const sellerCoords = {
    latitude: listing.latitude,
    longitude: listing.longitude,
  };

  const cityAndRadiusPool = availableHubs.filter(
    (h) =>
      h.countryCode === listing.countryCode &&
      normalizeCityKey(h.city) === sellerCityKey &&
      haversineMeters(sellerCoords, h) <= MAX_FAIR_MEET_RADIUS_METERS
  );
  const radiusPool = availableHubs.filter(
    (h) =>
      h.countryCode === listing.countryCode &&
      haversineMeters(sellerCoords, h) <= MAX_FAIR_MEET_RADIUS_METERS
  );
  const cityOnlyPool = availableHubs.filter(
    (h) =>
      h.countryCode === listing.countryCode &&
      normalizeCityKey(h.city) === sellerCityKey
  );
  const cityHubs =
    cityAndRadiusPool.length > 0
      ? cityAndRadiusPool
      : radiusPool.length > 0
        ? radiusPool
        : cityOnlyPool.length > 0
          ? cityOnlyPool
          : [...availableHubs].sort(
              (a, b) => haversineMeters(sellerCoords, a) - haversineMeters(sellerCoords, b)
            ).slice(0, 5);

  const sellerPublicLat = listing.latitude;
  const sellerPublicLng = listing.longitude;

  const anchorHub = cityHubs[0] ?? availableHubs[0];
  // Never rewrite cross-region Buyer coordinates onto Seller's city anchor; keep real distance for out-of-region guard.
  const effectiveBuyerLat = buyerArea.latitude;
  const effectiveBuyerLng = buyerArea.longitude;

  const seller = {
    id: 'seller',
    name: `${listing.sellerName} (Seller)`,
    publicDistrict: listing.district,
    avatarCode: listing.sellerAvatar,
    latitude: sellerPublicLat,
    longitude: sellerPublicLng,
  };
  const buyer = {
    id: 'buyer',
    name: `${buyerArea.name} (Buyer)`,
    publicDistrict: buyerArea.district,
    avatarCode: 'ME',
    latitude: effectiveBuyerLat,
    longitude: effectiveBuyerLng,
  };

  const hub = selectFairestHubForParticipants([seller, buyer], anchorHub.city, cityHubs.length ? cityHubs : availableHubs);
  return { seller, buyer, hub };
}
