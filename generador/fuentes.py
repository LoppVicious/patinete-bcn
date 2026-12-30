"""Cómo se traducen los tipos del censo de locales de Barcelona y de Overture a los de OSM que usa lugares.py."""

# Actividad del censo (principio del nombre, en minúsculas) -> (clave, valor) de OSM. Lo que falta sale como "Empresa".
CENSO = {
    "restaurants": "amenity=restaurant", "bars   /": "amenity=bar", "bars especials": "amenity=pub", "serveis de menjar take": "amenity=fast_food",
    "serveis de menjar i": "amenity=fast_food", "xocolateries": "amenity=ice_cream", "serveis d'allotjament": "tourism=hotel",
    "perruqueries": "shop=hairdresser", "centres d'est": "shop=beauty", "vestir": "shop=clothes", "calçat": "shop=shoes", "joieria": "shop=jewelry",
    "merceria": "shop=haberdashery", "arranjaments": "shop=tailor", "autoservei": "shop=supermarket", "pa, past": "shop=bakery", "carn": "shop=butcher",
    "ous": "shop=butcher", "fruites": "shop=greengrocer", "peix": "shop=seafood", "begudes": "shop=beverages", "plats prep": "shop=deli",
    "resta alim": "shop=convenience", "farm": "amenity=pharmacy", "drogueria": "shop=chemist", "tabac": "shop=tobacco", "herbolaris": "shop=health_food",
    "combustibles": "amenity=fuel", "sanitat": "healthcare=*", "ensenyament": "amenity=college", "reparacions": "shop=car_repair",
    "material equip": "shop=houseware", "mobles": "shop=furniture", "parament": "shop=hardware", "aparells dom": "shop=appliance", "floristeries": "shop=florist",
    "segells": "shop=antiques", "finances": "office=financial", "activitats immob": "office=estate_agent", "equipaments cult": "amenity=arts_centre",
    "informàtica": "shop=computer", "joguines": "shop=toys", "llibres": "shop=books", "música": "shop=music", "basars": "shop=variety_store",
    "souvenirs": "shop=gift", "arts gr": "shop=copyshop", "gimn": "leisure=fitness_centre", "altres equipaments esp": "leisure=sports_centre",
    "esports": "shop=sports", "pàrquings": "amenity=parking", "tintoreries": "shop=laundry", "equipaments rel": "amenity=place_of_worship",
    "veterinaris": "amenity=veterinary", "vehicles": "shop=car", "administració": "office=government", "òptiques": "shop=optician",
    "agències de v": "shop=travel_agency", "fotografia": "shop=photo", "locutoris": "shop=mobile_phone", "serveis de tele": "shop=mobile_phone",
    "grans mag": "shop=department_store", "serveis socials": "amenity=social_facility",
}

# valor de OSM -> categorías de Overture. Las que no están (playas, estaciones, fábricas, webs...) no se incluyen.
_OVERTURE = {
    "amenity": {
        "restaurant": "restaurant eat_and_drink", "bar": "bar tapas_bar cocktail_bar wine_bar beer_bar lounge sports_bar hookah_bar", "pub": "pub irish_pub",
        "cafe": "cafe coffee_shop cafeteria tea_room", "fast_food": "fast_food_restaurant sandwich_shop food_truck", "ice_cream": "ice_cream_shop dessert_shop frozen_yogurt_shop",
        "nightclub": "dance_club", "pharmacy": "pharmacy", "hospital": "hospital", "clinic": "outpatient_care_facility health_care medical_service_organization",
        "doctors": "doctors_office", "dentist": "dental_clinic general_dentistry cosmetic_dentistry orthodontics", "veterinary": "veterinarian animal_hospital",
        "bank": "bank bank_or_credit_union", "atm": "atm", "post_office": "post_office shipping_or_delivery_service courier_and_delivery_service",
        "police": "police_station", "townhall": "town_hall", "library": "library", "school": "school elementary_school high_school private_school public_school middle_school",
        "kindergarten": "preschool day_care_preschool", "university": "college_university", "college": "education vocational_and_technical_school specialty_school",
        "language_school": "language_school", "music_school": "music_school", "driving_school": "driving_school", "fuel": "gas_station fueling_station",
        "charging_station": "ev_charging_station", "car_wash": "car_wash", "car_rental": "car_rental_service", "parking": "parking",
        "marketplace": "farmers_market flea_market", "cinema": "movie_theater", "theatre": "theatre_venue", "arts_centre": "cultural_center music_venue",
        "community_centre": "community_center", "nursing_home": "retirement_home", "place_of_worship": "christian_place_of_worship roman_catholic_place_of_worship protestant_place_of_worship",
        "coworking_space": "coworking_space", "parcel_locker": "package_locker", "casino": "casino"},
    "healthcare": {"physiotherapist": "physical_therapy", "psychotherapist": "psychology", "podiatrist": "podiatry", "*": "naturopathic_medicine nutrition_service"},
    "shop": {
        "supermarket": "grocery_store supermarket", "convenience": "convenience_store korean_grocery_store asian_grocery_store food_and_beverage_store", "bakery": "bakery", "pastry": "patisserie_cake_shop cupcake_shop",
        "greengrocer": "produce_store", "butcher": "butcher_shop", "seafood": "fishmonger", "deli": "delicatessen", "cheese": "cheese_shop", "wine": "wine_store winery",
        "alcohol": "liquor_store", "confectionery": "candy_store", "chocolate": "chocolatier", "health_food": "health_food_store",
        "clothes": "clothing_store womens_clothing_store mens_clothing_store childrens_clothing_store lingerie_store fashion_boutique bridal_shop sportswear_store fashion_and_apparel_store",
        "shoes": "shoe_store", "jewelry": "jewelry_store", "watches": "watch_store", "fashion_accessories": "fashion_accessories_store", "second_hand": "second_hand_store",
        "optician": "eyewear_store", "hearing_aids": "hearing_aid_store", "cosmetics": "beauty_supply_store cosmetics_and_fragrance_store", "hairdresser": "hair_salon barber",
        "beauty": "beauty_salon nail_salon laser_hair_removal spa personal_or_beauty_service", "massage": "massage_therapy", "tattoo": "tattoo_and_piercing",
        "mobile_phone": "mobile_phone_store", "electronics": "electronics_store", "computer": "computer_store it_service_and_computer_repair", "appliance": "appliance_store",
        "hardware": "hardware_store", "doityourself": "building_supply_store home_improvement_store", "furniture": "furniture_store", "houseware": "home_goods_store",
        "bed": "mattress_store", "florist": "flowers_and_gifts_store florist", "pet": "pet_store pet_groomer", "books": "bookstore", "stationery": "office_supply_store",
        "copyshop": "printing_service", "gift": "gift_shop", "toys": "toy_store", "sports": "sporting_goods_store", "bicycle": "bike_store bike_rental",
        "motorcycle": "motorcycle_dealer", "motorcycle_repair": "motorcycle_repair", "car": "auto_dealer used_auto_dealer", "car_repair": "automotive_repair automotive_service",
        "car_parts": "auto_parts_store", "tobacco": "tobacco_shop", "e-cigarette": "vape_store", "lottery": "lottery_vendor", "mall": "shopping_mall", "department_store": "department_store",
        "laundry": "laundromat", "dry_cleaning": "dry_cleaning", "travel_agency": "travel_agent travel_service", "photo": "camera_and_photography_store", "art": "arts_crafts_and_hobby_store",
        "fabric": "fabric_store", "locksmith": "key_and_locksmith", "*": "shopping"},
    "tourism": {"hotel": "hotel resort lodging", "hostel": "hostel", "apartment": "holiday_rental_home", "museum": "museum", "gallery": "art_gallery"},
    "leisure": {"fitness_centre": "gym yoga_studio pilates_studio", "sports_centre": "sport_or_fitness_facility martial_arts_club", "dance": "dance_studio", "escape_game": "escape_room",
                "stadium": "stadium_arena"},
    "office": {"estate_agent": "real_estate_agent real_estate_service apartment_agent", "lawyer": "attorney_or_law_firm", "insurance": "insurance_agency auto_insurance",
               "tax_advisor": "tax_service", "government": "government_office", "diplomatic": "embassy",
               "*": "corporate_or_business_office professional_service architect advertising_agency marketing_agency information_technology_company business_consulting"},
}
OVERTURE = {c: f"{clave}={valor}" for clave, valores in _OVERTURE.items() for valor, cats in valores.items() for c in cats.split()}
# "pizza_restaurant" -> restaurante con la cocina "pizza"; las que no coinciden con OSM, aquí.
COCINA_OVERTURE = {"doner_kebab": "kebab", "breakfast_and_brunch": "brunch", "argentine": "argentinian", "barbecue": "steak_house", "steakhouse": "steak_house"}


def etiquetas_censo(actividad):
    a = actividad.lower().strip()
    return next((x for inicio, x in CENSO.items() if a.startswith(inicio)), "office=*").split("=")


def etiquetas_overture(cat):
    """(clave, valor, cocina) o None."""
    if cat in OVERTURE:
        return (*OVERTURE[cat].split("="), "")
    if cat and (cat.endswith("_restaurant") or cat == "steakhouse"):
        cocina = cat.removesuffix("_restaurant")
        return "amenity", "restaurant", COCINA_OVERTURE.get(cocina, cocina)
    return None
