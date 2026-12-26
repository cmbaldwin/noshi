require "test_helper"

class NoshisControllerTest < ActionDispatch::IntegrationTest
  test "GET / renders the noshi form" do
    get "/"
    assert_response :success
    assert_select "form#new_noshi"
  end

  test "GET /ja renders the noshi form in Japanese" do
    get "/ja"
    assert_response :success
    assert_select "form#new_noshi"
  end

  test "approved community backgrounds appear in the design picker" do
    user = User.create!(provider: "google_oauth2", uid: "pick1", email: "pick@x.com")
    bg = user.backgrounds.build(title: "Community BG", orientation: "landscape", status: "approved")
    bg.image.attach(io: File.open(Rails.root.join("test/fixtures/files/sample.png")),
                    filename: "sample.png", content_type: "image/png")
    bg.save!

    get "/"
    assert_response :success
    # Indexed after the 21 built-ins (0..20), so the first upload is id 21.
    assert_select "#list-noshi-21"
  end

  test "GET /en renders the noshi form in English" do
    get "/en"
    assert_response :success
    assert_select "form#new_noshi"
  end

  test "GET /about renders the about page" do
    get "/about"
    assert_response :success
  end

  test "GET /privacy renders the privacy policy page" do
    get "/privacy"
    assert_response :success
  end

  test "GET /en/privacy renders privacy page in English" do
    get "/en/privacy"
    assert_response :success
    assert_select "h1", text: "Privacy Policy"
  end

  test "GET /terms renders the terms of use page" do
    get "/terms"
    assert_response :success
  end

  test "GET /en/terms renders terms page in English" do
    get "/en/terms"
    assert_response :success
    assert_select "h1", text: "Terms of Use"
  end

  test "GET /noshis/new renders the form" do
    get "/noshis/new"
    assert_response :success
    assert_select "form#new_noshi"
  end

  test "GET /noshis/new with URL params renders the form" do
    get URI::DEFAULT_PARSER.escape("/noshis/new/3/foo,bar/御礼")
    assert_response :success
    assert_select "form#new_noshi"
    assert_select "#noshi_omotegaki[value='御礼']"
    assert_select "#noshi_name_1[value='bar']"
    assert_select "#list-noshi-2 input[checked]"
  end

  test "the language link keeps the current page" do
    get "/en/backgrounds?sort=new"
    assert_select "a.locale-link[href='/ja/backgrounds?sort=new']"
    get "/"
    assert_select "a.locale-link[href='/en']"
  end

  test "GET /up returns ok health status" do
    get "/up"
    assert_response :success
  end
end
